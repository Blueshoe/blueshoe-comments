import re
from urllib.parse import urlparse

from allauth.account.adapter import DefaultAccountAdapter
from allauth.socialaccount.adapter import DefaultSocialAccountAdapter
from allauth.socialaccount.models import SocialApp
from django.conf import settings
from django.db.models import Q
from django.http import HttpRequest


class CustomAccountAdapter(DefaultAccountAdapter):
    """
    Ensures frontend origins (e.g. https://www.blueshoe.io) are always recognized
    as safe callback redirect targets even if not in ALLOWED_HOSTS.
    """

    def is_safe_url(self, url: str) -> bool:
        try:
            if super().is_safe_url(url):
                return True
        except Exception:
            pass

        if not url:
            return False

        parsed = urlparse(url)
        origin = f"{parsed.scheme}://{parsed.netloc}".rstrip("/")

        # Check configured CORS origins
        for allowed in getattr(settings, "CORS_ALLOWED_ORIGINS", []):
            if allowed.rstrip("/") == origin:
                return True

        # Check regex origins
        for pattern in getattr(settings, "CORS_ALLOWED_ORIGIN_REGEXES", []):
            if re.match(pattern, origin):
                return True

        return False

    def is_login_by_code_required(self, login) -> bool:
        return False

    def get_login_redirect_url(self, request: HttpRequest) -> str:
        # 1. Prioritize explicitly requested safe redirect target
        session = getattr(request, "session", {}) if request else {}
        query = getattr(request, "GET", {}) if request else {}
        url = session.get("next") or query.get("next") or query.get("callback_url")
        if url and self.is_safe_url(url):
            return url

        if not request:
            return getattr(settings, "LOGIN_REDIRECT_URL", "https://www.blueshoe.io/auth-callback.html")

        # 2. Derive frontend host generically from current backend community host
        host = request.get_host().split(":")[0].lower()
        proto = "http" if host in ("localhost", "127.0.0.1") else "https"

        if host.startswith("community."):
            base_domain = host.removeprefix("community.")
            # blueshoe.de and blueshoe.io serve their main websites under www.
            if base_domain in ("blueshoe.de", "blueshoe.io"):
                frontend_host = f"www.{base_domain}"
            else:
                frontend_host = base_domain
        elif host.startswith("comments."):
            frontend_host = host.removeprefix("comments.")
        elif host in ("blueshoe.de", "blueshoe.io"):
            frontend_host = f"www.{host}"
        else:
            frontend_host = host

        return f"{proto}://{frontend_host}/auth-callback.html"


class CustomSocialAccountAdapter(DefaultSocialAccountAdapter):
    """
    Resolve SocialApps by request Host → Site.domain (not hardcoded SITE_ID).

    ``SocialApp.objects.on_site(request)`` uses ``get_current_site`` / ``SITE_ID``,
    so every community host would otherwise see site 1's providers. Admin assigns
    providers per Site; we honour that for list + login.
    """

    def pre_social_login(self, request: HttpRequest, sociallogin) -> None:
        """
        1. If user with verified email from OAuth (Google, GitHub, LinkedIn) already exists,
           connect the social account to the existing user so login succeeds instead of conflicting.
        2. If provider (X / Twitter) does not supply an email address, assign a deterministic placeholder.
        """
        from allauth.account.models import EmailAddress

        # Auto-connect if an existing user has the same verified email
        if not sociallogin.is_existing and sociallogin.email_addresses:
            verified_emails = [e.email for e in sociallogin.email_addresses if e.verified]
            if verified_emails:
                from allauth.account.internal.userkit import filter_users_by_email

                for email in verified_emails:
                    existing_users = filter_users_by_email(email)
                    if existing_users:
                        sociallogin.connect(request, existing_users[0])
                        return

        confirmed_email = sociallogin.account.extra_data.get("confirmed_email")
        if confirmed_email and not sociallogin.email_addresses and not sociallogin.user.email:
            sociallogin.user.email = confirmed_email
            sociallogin.email_addresses = [EmailAddress(email=confirmed_email, verified=True, primary=True)]
            return

        if not sociallogin.is_existing and not sociallogin.email_addresses and not sociallogin.user.email:
            uid = str(sociallogin.account.uid)
            handle = (sociallogin.account.extra_data.get("username") or uid).lower()
            placeholder = f"{handle}.{uid[:8]}@x.com"

            sociallogin.user.email = placeholder
            sociallogin.email_addresses = [EmailAddress(email=placeholder, verified=False, primary=True)]

    def populate_user(self, request: HttpRequest, sociallogin, data: dict):
        user = super().populate_user(request, sociallogin, data)
        if not user.first_name and data.get("name"):
            user.first_name = data["name"][:30]
        return user

    @staticmethod
    def _apps_for_request_host(qs, request: HttpRequest | None):
        """SocialApps linked to a Site whose domain matches the request Host."""
        if not request:
            return qs.none()

        host = request.get_host().split(":")[0].lower()
        # 1. Exact community host (e.g. community.django-hurricane.io)
        direct = qs.filter(sites__domain__iexact=host)
        if direct.exists():
            return direct

        # 2. Bare product domain if Site was stored without community. prefix
        bare = host.removeprefix("community.").removeprefix("comments.")
        if bare and bare != host:
            root = qs.filter(sites__domain__iexact=bare)
            if root.exists():
                return root

        return qs.none()

    def get_app(self, request: HttpRequest, provider: str, client_id: str | None = None) -> SocialApp:
        if client_id:
            return SocialApp.objects.get(provider=provider, client_id=client_id)

        qs = SocialApp.objects.filter(Q(provider=provider) | Q(provider_id=provider))
        if not qs.exists():
            raise SocialApp.DoesNotExist(f"No SocialApp found for provider '{provider}'.")

        matched = self._apps_for_request_host(qs, request)
        if matched.exists():
            return matched.first()

        # OAuth internals sometimes call get_app without a usable Host — fall back to
        # the (usually unique) SocialApp for this provider. list_apps stays host-strict.
        return qs.first()


    def list_apps(
        self, request: HttpRequest, provider: str | None = None, client_id: str | None = None
    ) -> list[SocialApp]:
        if provider:
            try:
                return [self.get_app(request, provider, client_id=client_id)]
            except SocialApp.DoesNotExist:
                return []

        qs = SocialApp.objects.all()
        if client_id:
            qs = qs.filter(client_id=client_id)

        matched = self._apps_for_request_host(qs, request)
        if not matched.exists():
            return []

        seen: set[str] = set()
        apps: list[SocialApp] = []
        for app in matched:
            key = app.provider_id or app.provider
            if key in seen:
                continue
            seen.add(key)
            apps.append(app)
        return apps
