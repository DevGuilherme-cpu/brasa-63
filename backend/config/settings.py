import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent

_env_file = BASE_DIR.parent / ".env"
if _env_file.exists():
    for _line in _env_file.read_text(encoding="utf-8").splitlines():
        _name, _sep, _value = _line.partition("=")
        if _sep and not _name.lstrip().startswith("#"):
            os.environ.setdefault(_name.strip(), _value.strip().strip("\"'"))


def required(name):
    value = os.environ.get(name)
    if not value:
        raise ImproperlyConfigured(f"Defina a variável de ambiente {name}.")
    return value


SECRET_KEY = required("DJANGO_SECRET_KEY")
DEBUG = os.environ.get("DJANGO_DEBUG") == "1"
ALLOWED_HOSTS = [h.strip() for h in os.environ.get("DJANGO_ALLOWED_HOSTS", "").split(",") if h.strip()]
# Na dúvida, HTTPS: só o desenvolvimento e o compose local desligam.
HTTPS = os.environ.get("DJANGO_HTTPS", "0" if DEBUG else "1") == "1"
DEMO_AUTO_ADVANCE = os.environ.get("DEMO_AUTO_ADVANCE") == "1"

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "drf_spectacular",
    "drf_spectacular_sidecar",
    "core",
    "catalog",
    "orders",
    "reservations",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": required("POSTGRES_DB"),
        "USER": required("POSTGRES_USER"),
        "PASSWORD": required("POSTGRES_PASSWORD"),
        "HOST": os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        "PORT": os.environ.get("POSTGRES_PORT", "5463"),
        "CONN_MAX_AGE": 60,
        "CONN_HEALTH_CHECKS": True,
        # Com parâmetros separados do SQL, o log de erros do PostgreSQL não recebe nome nem telefone.
        "OPTIONS": {"server_side_binding": True},
    }
}

# No banco porque a contagem dos limites precisa ser a mesma em todos os processos do gunicorn.
# A tabela nasce na migração core.0001.
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.db.DatabaseCache",
        "LOCATION": "throttle_cache",
        # Vencidos saem a cada minuto (core.throttling).
        # shortcut: acima de 5000 pares de IP e rota ativos no mesmo minuto, o Django descarta um terço
        # e essas contagens recomeçam. Se houver tráfego assim, limitar também no Nginx.
        "OPTIONS": {"MAX_ENTRIES": 5000},
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": f"django.contrib.auth.password_validation.{name}"}
    for name in ("MinimumLengthValidator", "CommonPasswordValidator", "NumericPasswordValidator")
]

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
LANGUAGE_CODE = "pt-br"
TIME_ZONE = "America/Araguaina"
USE_TZ = True
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

SESSION_COOKIE_SECURE = HTTPS
CSRF_COOKIE_SECURE = HTTPS
if HTTPS:
    # Só o nosso Nginx fala com o gunicorn, e ele sempre escreve este cabeçalho. O HSTS e o
    # redirecionamento também são dele, para valerem no site inteiro.
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    CSRF_TRUSTED_ORIGINS = [f"https://{host}" for host in ALLOWED_HOSTS if host != "*"]
X_FRAME_OPTIONS = "DENY"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {"mask_uuid": {"()": "core.logs.MaskUUID"}},
    "formatters": {"plain": {"format": "{asctime} {levelname} {message}", "style": "{"}},
    "handlers": {
        "console": {"class": "logging.StreamHandler", "filters": ["mask_uuid"], "formatter": "plain"}
    },
    "root": {"handlers": ["console"], "level": "WARNING"},
    # Sem isto, com DEBUG desligado o Django só manda erros por e-mail e eles se perdem.
    "loggers": {
        name: {"handlers": ["console"], "level": "INFO", "propagate": False}
        for name in ("django", "django.server")
    },
}

REST_FRAMEWORK = {
    # A API é pública: sem sessão, o cookie do painel não vale nela nem exige CSRF.
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["core.parsers.SafeJSONParser"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "TEST_REQUEST_DEFAULT_FORMAT": "json",
    "EXCEPTION_HANDLER": "core.errors.exception_handler",
    "DEFAULT_THROTTLE_CLASSES": ["core.throttling.IPThrottle"],
    # Quantos proxies nossos há na frente. 0 ignora X-Forwarded-For; 1 usa só o endereço
    # que o nosso Nginx acrescentou no fim, nunca o que o cliente escreveu antes.
    "NUM_PROXIES": int(os.environ.get("DJANGO_NUM_PROXIES", "0")),
    "DEFAULT_THROTTLE_RATES": {
        "categories": "120/min",
        "products": "120/min",
        "product": "120/min",
        "ingredients": "120/min",
        "order-quote": "60/min",
        "order-create": "10/min",
        "order": "120/min",
        "order-pay": "10/min",
        "availability": "60/min",
        "reservation-create": "5/min",
        "reservation": "120/min",
        "reservation-cancel": "5/min",
        "contact": "5/min",
    },
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Brasa 63",
    "DESCRIPTION": "API do restaurante fictício Brasa 63. O pagamento é simulado.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "SWAGGER_UI_DIST": "SIDECAR",
    "SWAGGER_UI_FAVICON_HREF": "SIDECAR",
    "SCHEMA_PATH_PREFIX": "/api/v1",
    "ENUM_NAME_OVERRIDES": {
        "OrderStatus": "orders.models.Order.Status",
        "ReservationStatus": "reservations.models.Reservation.Status",
    },
}
