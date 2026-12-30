# Plano do Brasa 63

Contrato da API: [API.md](API.md). Andamento: [../PROGRESSO.md](../PROGRESSO.md).

## 1. Estrutura de pastas

```
Restaurante/
  backend/
    config/            settings, urls, wsgi
    catalog/           categorias, produtos, ingredientes, estoque
    orders/            pedidos, preço, pagamento simulado, status
    reservations/      turnos e reservas
    core/              contato, saúde, comando seed_demo
    tests/
  frontend/
    public/models/     GLB otimizados (etapa 4)
    src/
      app/             rotas, provedores, layout
      pages/           uma pasta por página
      components/      peças de interface reutilizadas
      features/        cart, builder, checkout, reservation
      three/           cenas e burger, carregados sob demanda
      motion/          GSAP, Lenis, transições
      api/             cliente e tipos gerados do OpenAPI
      styles/tokens.css
    e2e/               Playwright
  nginx/
  design/direcoes/     as 3 direções visuais
  docs/
  .claude/agents/
  .github/workflows/
  compose.yml  .env.example
```

Código em inglês, interface e documentação em português.

## 2. Versões

Conferidas no npm e no PyPI em 30/12/2026.

| Pacote | Versão | Motivo, quando não é a última |
|---|---|---|
| Node | 22.23 (instalado) | atende Vite 8 e Vitest 5 |
| React | 19.3.1 | R3F 9.8 aceita `>=19 <19.4`: travar abaixo de 19.4 |
| TypeScript | **6.0.3** | a 7.1 existe, mas o typescript-eslint 8.79 exige `<6.1` |
| Vite / Vitest / ESLint | 8.4.6 / 5.1.2 / 10.17 | |
| three / R3F / drei | 0.188 / 9.8.2 / 10.7.9 | |
| @react-three/rapier | 2.2.0 | física do "Monte seu burger" |
| GSAP / @gsap/react / Lenis | 3.15.1 / 2.1.2 / 1.3.32 | |
| Tailwind | 4.3.5 | |
| React Router / TanStack Query / Zustand | 8.5.5 / 5.109 / 5.1.1 | rotas, dados do servidor, carrinho |
| Playwright | 1.66.1 | |
| Python | 3.13 | |
| Django | **5.2 LTS** | a 6.1 existe, mas o drf-spectacular 0.30 declara suporte só até a 6.0; a 5.2 tem suporte longo |
| DRF / drf-spectacular | 3.18.3 / 0.30.0 | |
| psycopg / gunicorn / pytest-django / ruff | 3.3.11 / 27.0.1 / 4.14 / 0.17.8 | |

A versão exata do PostgreSQL e do Nginx será fixada na criação dos contêineres.

## 3. Modelo do banco

```mermaid
erDiagram
  Category ||--o{ Product : agrupa
  Product ||--o{ RecipeItem : "é feito de"
  Ingredient ||--o{ RecipeItem : "entra em"
  Order ||--|{ OrderItem : contém
  OrderItem ||--o{ OrderItemIngredient : "camadas do burger montado"
  Product |o--o{ OrderItem : origem
  Ingredient |o--o{ OrderItemIngredient : origem
  Order ||--o{ StockMovement : baixou
  Order ||--o{ OrderEvent : histórico
  ReservationSlot ||--o{ Reservation : recebe
  Product { slug slug "único" decimal price int stock "nulo = controlado pelos ingredientes" bool is_active json allergens }
  Ingredient { slug slug "único" string role "bun_top, bun_bottom, patty, filling" decimal extra_price int stock int max_per_burger string model_key decimal thickness }
  RecipeItem { int position int quantity }
  Order { uuid public_id "único" uuid idempotency_key "único" string request_hash string status string customer_name string phone decimal total }
  OrderItem { string name "cópia" decimal unit_price "cópia" int quantity }
  OrderItemIngredient { string name "cópia" decimal extra_price "cópia" int position }
  StockMovement { int product_id "ou ingredient_id" int quantity bool returned }
  OrderEvent { string status datetime created_at }
  ReservationSlot { date date "único com time" time time int capacity int reserved }
  Reservation { uuid public_id "único" uuid idempotency_key "único" string request_hash int party_size string name string phone string status }
```

`ContactMessage` (nome, e-mail, mensagem) fica fora do diagrama por não ter relações.

### Regras que o banco garante

- **Lotação:** a reserva executa, numa transação, um único `UPDATE` que soma as pessoas **somente se** `reserved + pessoas <= capacity`. Se nenhuma linha mudar, a API responde 409. As `CheckConstraint` `0 <= reserved <= capacity` e `stock >= 0` são a segunda barreira. Dois pedidos simultâneos nunca passam do limite, porque o PostgreSQL trava a linha durante o `UPDATE`.
- **Estoque:** baixa no pagamento, com o mesmo `UPDATE` condicional, sempre em ordem de `id` para evitar travamento cruzado. Pedido não pago não prende estoque. Cada baixa vira um `StockMovement`, e o cancelamento devolve exatamente o que foi baixado, mesmo que a receita tenha mudado.
- **Preço:** o cliente envia só identificadores e quantidades. O servidor calcula e grava uma cópia do nome e do preço, para o pedido antigo não mudar quando o cardápio mudar.
- **Clique duplo ao criar:** o registro com a `Idempotency-Key` é inserido **antes** de somar os lugares, na mesma transação. Se a chave já existe, a API busca o original e compara o `request_hash`: igual devolve o registro, diferente responde 409.
- **Clique duplo ao pagar ou cancelar:** primeiro `UPDATE ... SET status = novo WHERE id = ? AND status IN (permitidos)`; só mexe em estoque ou lugares quem mudou a linha. O painel usa a mesma função da API.
- **Turnos:** calculados por regra (horários, capacidade padrão, dia fechado). A linha de `ReservationSlot` nasce com `get_or_create` na primeira reserva, sem tarefa agendada.

## 4. Decisões

| Decisão | Por quê |
|---|---|
| Sem conta de cliente | Pedido e reserva são abertos por um código UUID, impossível de adivinhar na prática. Menos atrito e menos dado pessoal. |
| Reservas em turnos fixos: 18h, 20h e 22h | Um turno não invade o outro, então a lotação é uma conta por linha. |
| Só retirada no balcão | Entrega traria endereço, taxa e área sem mostrar nada novo. |
| Sem Celery nem Redis | Não há tarefa demorada. |
| Status avança sozinho com `DEMO_AUTO_ADVANCE=1` | Quem visita o portfólio vê o acompanhamento funcionar sem alguém no painel. Uma única função grava os avanços vencidos e seus eventos, com o horário calculado; roda na consulta do cliente, na lista do painel e antes de cada ação, para os dois lados verem o mesmo status. |
| Carrinho no navegador | O servidor só recalcula com `POST /orders/quote/`. |
| Testes em PostgreSQL | O SQLite não reproduz a disputa simultânea de lotação. |

## 5. Páginas

| Rota | Página | 3D |
|---|---|---|
| `/` | Início | hero e desmontagem |
| `/cardapio` | Cardápio | inclinação em CSS |
| `/cardapio/:slug` | Produto | burger do produto |
| `/monte` | Monte seu burger | pilha com física |
| `/carrinho` | Carrinho e finalização | não |
| `/pedido/:id` | Acompanhamento | não |
| `/reservas` | Reservas | não |
| `/reserva/:id` | Ver e cancelar a reserva | não |
| `/sobre`, `/contato`, `*` | Sobre, Contato, 404 | não |

## 6. Wireframes

O Início já está desenhado nas três direções. As demais valem para qualquer uma delas.

```
CARDÁPIO, computador                      PRODUTO, computador
+--------------------------------------+  +--------------------------------------+
| Brasa 63        Cardápio ... Carrinho|  | Brasa 63                     Carrinho|
| Burgers  Acompanhamentos  Bebidas    |  |                    | Jalapão         |
| +--------+ +--------+ +--------+     |  |    burger 3D       | descrição       |
| | visual | | visual | | visual |     |  |    (arrastar gira) | alergênicos     |
| | nome   | | nome   | | nome   |     |  |                    | [-] 1 [+]       |
| | preço +| | preço +| | preço +|     |  |                    | [Adicionar R$46]|
| +--------+ +--------+ +--------+     |  | camadas da receita                   |
+--------------------------------------+  +--------------------------------------+

MONTE, computador                         MONTE, celular
+--------------------------------------+  +----------------+
| ingredientes  |  pilha 3D  | resumo  |  |   pilha 3D     |
| carne   [+]   |            | carne   |  |                |
| queijo  [+]   |            | queijo  |  | carne queijo > | rolagem lateral
| bacon   [+]   |            | R$ 47   |  | resumo   R$ 47 | fixo embaixo
| esgotado      |            |[Adicion]|  | [Adicionar]    |
+--------------------------------------+  +----------------+

CARRINHO                                  RESERVAS
+--------------------------------------+  +--------------------------------------+
| item   [-] 2 [+]   R$ 84   remover   |  | Pessoas   [-] 2 [+]                  |
| item   [-] 1 [+]   R$ 12   remover   |  | Data      calendário                 |
| Nome, telefone                       |  | Turno     18h  20h  22h (lotado)     |
| Pagamento SIMULADO: nada é cobrado   |  | Nome, telefone                       |
| Total R$ 96        [Fazer pedido]    |  | [Reservar mesa]                      |
+--------------------------------------+  +--------------------------------------+

PEDIDO                                    SOBRE e CONTATO
+--------------------------------------+  +--------------------------------------+
| Em preparo                           |  | texto em coluna estreita, foto/3D    |
| Recebido > Pago > Em preparo > Pronto|  | formulário: nome, e-mail, mensagem   |
| itens e total                        |  | horário; Palmas, Tocantins           |
+--------------------------------------+  +--------------------------------------+
```

`/reserva/:id` repete o desenho do PEDIDO: data, turno, pessoas e o botão "Cancelar reserva".

Todas as telas com dados têm carregando, vazio e erro com ação para resolver.

## 7. Divisão do trabalho

| Etapa | Dono | Em paralelo |
|---|---|---|
| 2. Backend | backend, depois qa | infra cria só o PostgreSQL do compose |
| 3. Frontend | designer (tokens), depois frontend + artista-3d | os dois, em pastas separadas |
| 4. Meshy | artista-3d | não |
| 5. Animações | animador | não |
| 6. Infra | infra | qa amplia o ponta a ponta |
| 7. Auditoria | revisor e qa | donos corrigem |

## 8. Riscos

| Risco | Como tratar |
|---|---|
| Desempenho 80+ no celular com 3D no hero | Primeira pintura sem WebGL: imagem estática, e o 3D entra depois. É a meta mais difícil do projeto. |
| Peças da Meshy com escala e eixo diferentes | Normalizar num script do gltf-transform; as alturas ficam num único arquivo. |
| 60 e 30 fps | Medir em aparelho real; o Chrome do computador não prova o celular. |
