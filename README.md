# Brasa 63

Site 3D de uma hamburgueria artesanal **fictícia** de Palmas/TO: cardápio, "monte seu burger" em 3D, pedido com pagamento simulado, reserva de mesas e painel da equipe.

![O burger se abre em camadas com a rolagem e é montado peça por peça](docs/capturas/brasa63.gif)

| Início | Cardápio | Monte seu burger |
|---|---|---|
| ![Início](docs/capturas/inicio.jpg) | ![Cardápio](docs/capturas/cardapio.jpg) | ![Monte seu burger](docs/capturas/monte.jpg) |

![Início, cardápio, monte seu burger e reservas no celular](docs/capturas/celular.jpg)

## Como rodar

Precisa só do Docker.

1. Copie `.env.example` para `.env` e preencha `POSTGRES_PASSWORD` e `DJANGO_SECRET_KEY` com textos longos e aleatórios.
2. Suba tudo, já com o cardápio de exemplo:

   ```
   docker compose up -d --build --wait
   ```

3. Abra http://localhost:8080. A documentação da API fica em `/api/docs/`.
4. Para entrar no painel, em `/admin/`, crie um usuário:

   ```
   docker compose exec api python manage.py createsuperuser
   ```

## Arquitetura

```mermaid
flowchart LR
  P[Navegador<br/>React + Three.js] -->|/| N[Nginx<br/>site pronto, cache, limites]
  P -->|/api e /admin| N
  N --> G[Django + DRF<br/>gunicorn]
  G --> B[(PostgreSQL)]
  S[setup<br/>migrações e cardápio] --> B
  C[cleanup<br/>só no site público] --> B
```

Só o Nginx recebe conexões de fora. A API não tem porta publicada, e a do banco só atende no próprio computador.

| Parte | Tecnologias |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Three Fiber, GSAP, Lenis, Tailwind, TanStack Query, Zustand |
| Backend | Python 3.13, Django 5.2, Django REST Framework, OpenAPI |
| Banco | PostgreSQL 18 |
| Infra | Docker Compose, Nginx, GitHub Actions |
| Testes | pytest, Vitest, Playwright |

## Decisões técnicas

- **O preço é sempre do servidor.** O navegador envia só o que foi escolhido e a quantidade.
- **Sem vender o que não tem.** A baixa de estoque e a ocupação das mesas são um único `UPDATE` com condição: com compras simultâneas, o banco aceita uma e recusa a outra.
- **Repetir não duplica.** Pedido e reserva levam uma chave única. Clique duplo ou queda da rede devolvem o mesmo registro.
- **3D sem atrasar a página.** Primeiro aparecem imagens do burger; o 3D entra depois, no mesmo lugar. Sem placa de vídeo ou com "reduzir movimento", ficam as imagens.
- **Celular com modelo próprio.** Mesmas peças, com um terço dos triângulos, texturas menores e sem sombra em tempo real. O preparo da cena é dividido em tarefas curtas, para não travar o toque.
- **O React não redesenha a cada quadro.** A rolagem escreve variáveis CSS, que textos, imagens e 3D leem juntos.
- **Limite de requisições em duas camadas.** O Nginx segura rajadas, e o Django conta por IP no PostgreSQL, sem precisar de Redis.
- **Dados de visitantes duram pouco.** No site público, uma rotina apaga o que tem mais de um dia e repõe o estoque.

Mais detalhes em [docs/PLANO.md](docs/PLANO.md), [docs/API.md](docs/API.md) e, para publicar, [docs/DEPLOY.md](docs/DEPLOY.md).

## Qualidade

Medido em 01/01/2027, com o site no Docker, num computador com Intel UHD.

| Lighthouse no celular | Desempenho | Acessibilidade | Boas práticas | SEO |
|---|---|---|---|---|
| Início (mediana de 5) | 94 | 100 | 100 | 100 |
| Monte seu burger (mediana de 5) | 97 | 100 | 100 | 100 |
| Cardápio | 98 | 100 | 100 | 100 |
| Reservas | 100 | 100 | 100 | 100 |

O Lighthouse simula o celular. Nas páginas com 3D, a nota variou de 83 a 98 entre medições. Ainda não houve teste num aparelho real.

- 239 testes de backend, com preço, estoque, lotação e pedidos simultâneos.
- 10 testes de unidade no frontend.
- 40 testes de ponta a ponta no navegador, em computador e celular, incluindo falta de internet e 3D.

## Desenvolvimento

```
docker compose up -d --wait db

cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
.venv\Scripts\python manage.py migrate
.venv\Scripts\python manage.py seed_demo
.venv\Scripts\python manage.py runserver 8063

cd frontend
npm install
npm run dev
```

Os comandos são do Windows; no Linux e no macOS, troque `.venv\Scripts\` por `.venv/bin/`. O site abre em http://localhost:5173.

| Teste | Comando |
|---|---|
| Backend | `python -m pytest`, em `backend/` |
| Frontend | `npm run lint`, `npm test` e `npm run e2e`, em `frontend/` |

## Uso de IA

- **Código:** foi escrito com o Claude Code, da Anthropic, incluindo testes e documentação. Eu defini o que o site deveria ter, escolhi a direção visual e aprovei cada etapa antes da seguinte.
- **Modelos 3D:** bacon e alface foram gerados na Meshy e depois otimizados para a web. Os pães, a carne, o queijo, o tomate e a cebola foram modelados em código.

## Avisos

Restaurante, pedidos, pagamentos e reservas são fictícios.
