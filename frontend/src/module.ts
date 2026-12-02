import type { ModuleDependencies, Nuxt } from '@nuxt/schema'
import type { CommunityThemeConfig } from './runtime/types/theme'
import { existsSync, promises as fsp } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  addComponent,
  addImportsDir,
  addPlugin,
  createResolver,
  defineNuxtModule,
  hasNuxtModule,
} from '@nuxt/kit'
import { defu } from 'defu'

export interface ModuleOptions {
  /** Community API base URL (also settable via NUXT_PUBLIC_COMMUNITY_API_BASE) */
  apiBase?: string
  /** Copy auth-callback.html into the host app public/ directory */
  authCallback?: boolean
  /**
   * Install / use `nuxt-schema-org` for Comment JSON-LD (default: true).
   * No-op when the host already has `nuxt-schema-org` or `@nuxtjs/seo`.
   */
  schemaOrg?: boolean
}

const defaultTheme: CommunityThemeConfig = {
  accent: 'var(--ui-primary, #0284c7)',
  bg: 'var(--ui-bg, #ffffff)',
  color: 'var(--ui-text, #1e293b)',
  radius: '8px',
  // Inherit host app typography unless the app sets theme.font in appConfig.
  font: 'inherit',
  dark: {
    bg: 'var(--ui-bg, #0f172a)',
    color: 'var(--ui-text, #e2e8f0)',
  },
}

function hostHasSchemaOrg(nuxt: Nuxt): boolean {
  return hasNuxtModule('nuxt-schema-org', nuxt) || hasNuxtModule('@nuxtjs/seo', nuxt)
}

async function syncAuthCallback(src: string, publicDir: string) {
  const dest = join(publicDir, 'auth-callback.html')
  const source = await fsp.readFile(src, 'utf8')
  const current = await fsp.readFile(dest, 'utf8').catch(() => null)
  if (current === source)
    return
  await fsp.mkdir(publicDir, { recursive: true })
  await fsp.writeFile(dest, source)
}

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: '@blueshoe/community-widget',
    configKey: 'community',
    compatibility: {
      nuxt: '>=4.6.0',
    },
  },
  // `installModule()` skips the dependencies of `nuxt-schema-org` (nuxt-site-config),
  // so it is declared here and Nuxt installs the whole tree.
  moduleDependencies(nuxt): ModuleDependencies {
    const options = (nuxt.options as { community?: ModuleOptions }).community
    if (options?.schemaOrg === false || hostHasSchemaOrg(nuxt))
      return {}
    return { 'nuxt-schema-org': {} }
  },
  defaults: {
    apiBase: '',
    authCallback: true,
    schemaOrg: true,
  },
  setup(options, nuxt) {
    const resolver = createResolver(import.meta.url)

    nuxt.options.runtimeConfig.public.community = defu(
      nuxt.options.runtimeConfig.public.community as Record<string, unknown> | undefined,
      {
        apiBase: options.apiBase || '',
      },
    )

    nuxt.options.appConfig.community = defu(
      (nuxt.options.appConfig as { community?: unknown }).community as Record<string, unknown> | undefined,
      { theme: defaultTheme },
    )

    // Published package ships compressed CSS; local/source links use SCSS.
    const cssCompiled = resolver.resolve('./runtime/assets/css/community.css')
    const cssPath = existsSync(cssCompiled)
      ? cssCompiled
      : resolver.resolve('./runtime/assets/scss/index.scss')
    if (!nuxt.options.css.includes(cssPath))
      nuxt.options.css.push(cssPath)

    addPlugin(resolver.resolve('./runtime/plugins/community-theme'))
    addImportsDir(resolver.resolve('./runtime/composables'))

    // Public widgets only — nested UI pieces stay local imports.
    addComponent({
      name: 'CommunityComments',
      filePath: resolver.resolve('./runtime/components/CommunityComments.vue'),
    })
    addComponent({
      name: 'CommunityReactions',
      filePath: resolver.resolve('./runtime/components/CommunityReactions.vue'),
    })

    // Runtime code imports `#community/schema-org`; without nuxt-schema-org (disabled
    // or missing) it points at a no-op so the build never breaks on `#schema-org/app`.
    nuxt.hook('modules:done', () => {
      const adapter = '#schema-org/app' in nuxt.options.alias
        ? './runtime/schema-org/nuxt-schema-org'
        : './runtime/schema-org/noop'
      nuxt.options.alias['#community/schema-org'] = resolver.resolve(adapter)
    })

    if (options.authCallback !== false) {
      const callbackDir = resolver.resolve('./runtime/public')

      nuxt.hook('nitro:config', async (nitroConfig) => {
        try {
          // Overwrite stale copies so callback fixes ship with module updates.
          await syncAuthCallback(
            join(callbackDir, 'auth-callback.html'),
            resolve(nuxt.options.rootDir, nuxt.options.dir.public),
          )
        }
        catch {
          // Host may not have a writable public/ — Nitro still serves the file below.
        }
        nitroConfig.publicAssets ||= []
        nitroConfig.publicAssets.push({
          dir: callbackDir,
          maxAge: 60 * 60 * 24 * 7,
        })
      })
    }
  },
})
