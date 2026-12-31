# Contrato da API

Base: `/api/v1/`. JSON. Valores em texto decimal (`"42.00"`), datas em ISO 8601, fuso `America/Araguaina`.
Este arquivo vale até a etapa 2. Depois, a fonte é o OpenAPI gerado em `/api/schema/` (página em `/api/docs/`), e os tipos do frontend saem dele.

## Rotas

| Método | Rota | Para quê | Sucesso | Limite por IP |
|---|---|---|---|---|
| GET | `/categories/` | categorias em ordem | 200 | 120/min |
| GET | `/products/?category=slug` | produtos ativos | 200 | 120/min |
| GET | `/products/{slug}/` | produto com receita | 200 | 120/min |
| GET | `/ingredients/` | opções do "Monte seu burger" | 200 | 120/min |
| POST | `/orders/quote/` | calcular preço, sem gravar | 200 | 60/min |
| POST | `/orders/` | criar pedido | 201 | 10/min |
| GET | `/orders/{public_id}/` | acompanhar | 200 | 120/min |
| POST | `/orders/{public_id}/pay/` | pagamento **simulado** | 200 | 10/min |
| GET | `/reservations/availability/?date=2027-01-15&party_size=2` | turnos do dia | 200 | 60/min |
| POST | `/reservations/` | reservar | 201 | 5/min |
| GET | `/reservations/{public_id}/` | ver reserva | 200 | 120/min |
| POST | `/reservations/{public_id}/cancel/` | cancelar e liberar lugares | 200 | 5/min |
| POST | `/contact/` | mensagem | 201 | 5/min |
| GET | `/health/` | API e banco no ar | 200 | só o geral |

`POST /orders/` e `POST /reservations/` exigem o cabeçalho `Idempotency-Key: <uuid>`. Repetir a chave devolve 200 com o registro original. A mesma chave com outro conteúdo devolve 409 `idempotency_conflict`.

## Formatos

Produto, igual na lista e no detalhe:

```json
{
  "slug": "brasa-63", "name": "Brasa 63", "description": "...",
  "category": "burgers", "price": "42.00", "available": true, "allergens": ["glúten", "leite"],
  "recipe": [{ "ingredient": "pao-de-baixo", "name": "Pão de baixo", "position": 0, "quantity": 1, "model_key": "bun_bottom" }]
}
```

Ingrediente:

```json
{ "slug": "bacon", "name": "Bacon", "description": "...", "role": "filling",
  "extra_price": "7.00", "available": true, "max_per_burger": 3, "model_key": "bacon", "thickness": "0.10" }
```

Itens, em `/orders/quote/` e `/orders/`. Cada item é um produto **ou** um burger montado, de baixo para cima:

```json
{
  "customer_name": "Ana", "phone": "63999990000",
  "items": [
    { "type": "product", "product": "brasa-63", "quantity": 2 },
    { "type": "custom", "ingredients": ["pao-de-baixo", "carne", "queijo", "pao-de-cima"], "quantity": 1 }
  ]
}
```

A cotação recebe só `items` e responde:

```json
{ "items": [{ "name": "Brasa 63", "unit_price": "42.00", "quantity": 2, "subtotal": "84.00" }], "total": "84.00" }
```

Se o cliente enviar algum preço, o campo é recusado com 400.

Preço do burger montado: soma do `extra_price` de **todas** as camadas, pães incluídos, sem preço base. Exemplo: pão de baixo 4.00 + carne 16.00 + queijo 5.00 + pão de cima 4.00 = `29.00`.

Pedido:

```json
{
  "public_id": "uuid", "status": "preparing", "total": "84.00", "payment_simulated": true,
  "items": [{ "name": "Brasa 63", "unit_price": "42.00", "quantity": 2, "subtotal": "84.00", "ingredients": [] }],
  "events": [{ "status": "received", "created_at": "2027-01-15T18:02:11-03:00" }]
}
```

Num burger montado, `name` é "Burger montado" e `ingredients` traz as camadas de baixo para cima: `[{ "name": "Carne", "extra_price": "16.00" }]`.

Status: `received` → `paid` → `preparing` → `ready` → `picked_up`. `canceled` é possível até `preparing`, pelo painel, e devolve o estoque se já houve pagamento.
Repetir `pay` num pedido já pago, ou `cancel` numa reserva já cancelada, devolve 200 com o registro e não repete o efeito.
O `GET` do pedido e da reserva **não** devolve telefone.

`POST /orders/{id}/pay/` recebe `{ "outcome": "approve" }` ou `{ "outcome": "decline" }`. Não existe campo de cartão. `decline` devolve 402 `payment_declined` e mantém `received`, para tentar de novo.

Disponibilidade e reserva:

```json
{ "date": "2027-01-15", "slots": [{ "time": "20:00", "available": true, "seats_left": 12 }] }
{ "date": "2027-01-15", "time": "20:00", "party_size": 2, "name": "Ana", "phone": "63999990000" }
```

A segunda linha é o envio. A resposta da reserva é:

```json
{ "public_id": "uuid", "status": "confirmed", "date": "2027-01-15", "time": "20:00", "party_size": 2, "name": "Ana" }
```

O status da reserva é `confirmed` ou `canceled`. Às segundas, a disponibilidade devolve 200 com `slots: []`. São 40 lugares por turno.

Contato: `{ "name", "email", "message" }`, devolvido igual na resposta. Categoria: `{ "slug", "name" }`.

## Validações

- Quantidade de 1 a 20 por item, até 20 itens por pedido.
- Burger montado: um pão de baixo no início, um pão de cima no fim, ao menos uma carne, até 10 camadas entre os pães e respeito a `max_per_burger`.
- Reserva: de 1 a 8 pessoas, de hoje até 60 dias, turno ainda não iniciado, casa fechada às segundas.
- Campo desconhecido no corpo é recusado, não só preço.
- Produto inexistente ou inativo dentro de um pedido é 400 no campo; o 404 é só para a URL.
- Telefone brasileiro com DDD, guardado só com números.

## Erros

Sempre o mesmo formato. Campo dentro de lista vem com o caminho: `"items.0.quantity"`. `fields` aparece em erro de validação e `items` em `out_of_stock`:

```json
{ "error": { "code": "validation_error", "message": "Confira os campos destacados.", "fields": { "phone": ["Informe o DDD e o número."] } } }
{ "error": { "code": "out_of_stock", "message": "Alguns itens acabaram.", "items": [{ "slug": "bacon", "name": "Bacon", "available": 1 }] } }
```

| HTTP | `code` | Quando |
|---|---|---|
| 400 | `validation_error` | campo inválido |
| 402 | `payment_declined` | recusa simulada |
| 404 | `not_found` | não existe ou está inativo |
| 405 | `method_not_allowed` | método errado para a rota |
| 409 | `out_of_stock` | acabou; `items` diz o que e quanto resta. Aviso ao criar o pedido, garantia ao pagar |
| 409 | `slot_full` | não cabe o grupo no turno |
| 409 | `invalid_status` | ação impossível no status atual |
| 409 | `idempotency_conflict` | chave repetida com outro conteúdo |
| 413 | `validation_error` | corpo acima de 64 KB (Nginx) |
| 415 | `unsupported_media_type` | corpo que não é JSON |
| 429 | `throttled` | limite atingido, com `Retry-After` |
| 500 | `server_error` | falha inesperada |
| 503 | `unavailable` | banco fora do ar, ou API parada (Nginx) |

Além dos limites por rota, o Nginx aceita 20 requisições por segundo por IP em toda a API, com folga de 60.
