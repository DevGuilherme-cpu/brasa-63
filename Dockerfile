# Duas imagens: "api" (Django com gunicorn) e "web" (Nginx com o site pronto e os estáticos do painel).

FROM python:3.13.18-slim-trixie AS api
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir --disable-pip-version-check -r requirements.txt
COPY backend .
# Valores só para o comando rodar: nada disto fica na imagem nem vale em execução.
RUN DJANGO_SECRET_KEY=build POSTGRES_DB=build POSTGRES_USER=build POSTGRES_PASSWORD=build \
    python manage.py collectstatic --noinput -v 0
USER 10001
EXPOSE 8000
CMD ["gunicorn", "config.wsgi", "--bind", "0.0.0.0:8000", "--workers", "2", "--threads", "4", \
     "--worker-tmp-dir", "/dev/shm", "--timeout", "30", "--no-control-socket", "--max-requests", "2000", "--max-requests-jitter", "200"]

FROM node:22.23.5-alpine AS site
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend .
RUN npm run build
# Compactado uma vez aqui, com o máximo de esforço; o Nginx só entrega.
RUN find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' \) -exec gzip -9 -k {} +

FROM nginx:1.30.9-alpine-slim AS web
COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY nginx/real_ip.conf.template /etc/nginx/templates/
ENV NGINX_ENVSUBST_OUTPUT_DIR=/tmp TRUSTED_PROXY=127.0.0.1
COPY --from=site /app/dist /srv/site
COPY --from=api /app/staticfiles /srv/static
USER nginx
EXPOSE 8080
