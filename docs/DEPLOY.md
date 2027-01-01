# Publicar o site de graça na Oracle Cloud

Conferido em 01/01/2027 na documentação oficial. Limites gratuitos mudam: confira de novo no dia. **Nada foi publicado ainda.**

Tudo o que dá para preparar no código está pronto: `compose.deploy.yml` põe o Caddy, com HTTPS automático, na frente do site, e `deploy/instalar.sh` instala tudo na máquina com um comando. O que falta depende de conta, cartão e celular, então só você pode fazer.

## Como não ser cobrado

1. **Nunca clique em "Upgrade" nem em "Pay As You Go".** A Oracle diz que o cartão só é cobrado se você mudar para a conta paga. É a proteção principal.
2. No cadastro aparece uma reserva de **US$ 1** no cartão, que depois é devolvida. Se aparecer uma reserva de **US$ 100**, é a mudança para conta paga: cancele.
3. Crie só o que está neste guia, sempre na região escolhida no cadastro e com o selo **Always Free-eligible**.
4. Os 30 dias iniciais incluem US$ 300 de crédito. **Não use esse crédito**: o que for pago é recolhido no fim. Se as máquinas ARM passarem do limite gratuito, todas elas são desligadas e, 30 dias depois, apagadas.
5. Uma vez por mês, abra **Billing & Cost Management > Cost Analysis**. O valor deve ser zero. Um orçamento (*budget*) só manda aviso por e-mail, não bloqueia gasto.

| Gratuito para sempre | Limite | Este site usa |
|---|---|---|
| Máquina ARM (`VM.Standard.A1.Flex`) | 2 núcleos e 12 GB no total | 1 núcleo e 3 GB |
| Disco | 200 GB no total | cerca de 50 GB |
| Tráfego de saída | 10 TB por mês | quase nada |

Não consegui confirmar o preço do IP público em página oficial: as de preço não abriram para consulta. Use um só, o que já vem com a máquina, e confira se a tela de criação mostra custo zero.

## Passo a passo

Separe cerca de uma hora. Se alguma tela estiver diferente, pare e pergunte antes de confirmar.

### 1. Criar a conta

1. Entre em https://www.oracle.com/cloud/free/ e clique em **Start for free**.
2. Preencha com seus dados reais. Você vai precisar de um celular e de um cartão de crédito. A Oracle costuma recusar cartão virtual e pré-pago.
3. Em **Home Region**, escolha **Brazil East (São Paulo)** ou **Brazil Southeast (Vinhedo)**. **Não dá para mudar depois.**
4. Ative a verificação em duas etapas quando for oferecida.

### 2. Criar a rede

1. No menu, abra **Networking > Virtual Cloud Networks** e clique em **Start VCN Wizard**.
2. Escolha **Create VCN with Internet Connectivity**, dê o nome `brasa63` e confirme o resto como está.
3. Abra a rede criada, depois **Security Lists > Default Security List** e clique em **Add Ingress Rules**. Crie três regras, todas com **Source CIDR** `0.0.0.0/0`:

   | Protocolo | Porta de destino |
   |---|---|
   | TCP | 80 |
   | TCP | 443 |
   | UDP | 443 |

Não abra nenhuma outra porta. A 22, para você entrar na máquina, já vem aberta.

### 3. Criar a máquina

1. Abra **Compute > Instances** e clique em **Create instance**. Nome: `brasa63`.
2. Em **Image**, escolha **Canonical Ubuntu 24.04**.
3. Em **Shape**, escolha **Ampere > VM.Standard.A1.Flex**, com **1 OCPU** e **3 GB** de memória. Confira o selo **Always Free-eligible**.
4. Em **Networking**, escolha a rede `brasa63`, a sub-rede **pública**, e deixe marcado **Assign a public IPv4 address**.
5. Em **SSH keys**, clique em **Save private key** e guarde o arquivo. Ele é a chave da máquina: não mande a ninguém nem coloque no Git.
6. Clique em **Create**, espere ficar **Running** e anote o **Public IP address**.

Se aparecer **Out of host capacity**, a região está sem máquinas gratuitas no momento. Tente mais tarde. A Oracle sugere mudar para a conta paga: não aceite.

### 4. Criar o endereço

1. Entre em https://www.duckdns.org com a sua conta do GitHub.
2. Escolha um nome, como `brasa63`, e clique em **add domain**.
3. No campo **current ip**, cole o IP da máquina e clique em **update ip**.

O site vai ficar em `https://NOME.duckdns.org`. Se você já tiver um domínio, crie nele um registro **A** com o IP.

### 5. Entrar na máquina

No PowerShell do seu computador, troque o caminho da chave e o IP:

```
icacls "C:\caminho\da\chave.key" /inheritance:r /grant:r "$($env:USERNAME):R"
ssh -i "C:\caminho\da\chave.key" ubuntu@IP_DA_MAQUINA
```

Na primeira vez, responda `yes`.

### 6. Publicar

**Este passo coloca o site no ar.** Dentro da máquina, troque o endereço pelo seu:

```
git clone https://github.com/DevGuilherme-cpu/brasa-63.git
cd brasa-63
bash deploy/instalar.sh NOME.duckdns.org
```

O script instala o Docker, cria senhas novas só para o servidor e liga o site. Pode levar vários minutos.

Depois, crie o seu usuário do painel, com uma senha longa que você não use em outro lugar:

```
sudo docker compose exec api python manage.py createsuperuser
```

### 7. Conferir

- `https://NOME.duckdns.org` abre com o cadeado, e `http://` leva para `https://`.
- Monte um burger, faça um pedido e uma reserva com dados fictícios.
- Entre no painel, em `/admin/`.
- Abra num celular de verdade.

## Depois de publicado

| Para | Comando, dentro de `brasa-63` |
|---|---|
| Atualizar | `git pull && bash deploy/instalar.sh NOME.duckdns.org` |
| Ver se está tudo de pé | `sudo docker compose ps` |
| Ver os erros | `sudo docker compose logs --tail 50` |
| Tirar do ar | `sudo docker compose down` (os dados ficam) |

- **A Oracle pode recolher máquina parada.** Isso vale quando, por 7 dias, CPU, rede e memória ficam todas abaixo de 20%. Por isso a máquina tem só 3 GB: o uso normal deve passar de 20% da memória. Confira em **Metrics** na primeira semana. Se ficar abaixo, reduza para 2 GB.
- **Sem cópia de segurança.** Os dados são de demonstração e apagados todo dia. Se a máquina se perder, repita os passos 3 a 6.
- **Se o site não abrir**, confira nesta ordem: as regras do passo 2, o IP no DuckDNS e `sudo docker compose logs caddy`.
- **Para encerrar tudo**, apague a máquina em **Compute > Instances > Terminate**, marcando a opção de apagar também o disco.

## O que já foi testado

- No Docker deste computador: HTTPS com certificado local, redirecionamento, login do painel, recusa de outra origem e de IP falsificado, log sem o código do pedido.
- O instalador rodou só com um Docker simulado.
- Falta ver na máquina real: certificado público, IP do visitante e desempenho.

## Outras opções comparadas

Pesquisado em 31/12/2026.

| Opção | O que oferece de graça | Problema para este projeto |
|---|---|---|
| **Oracle Cloud Always Free** (máquina virtual) | 2 núcleos ARM, 12 GB de memória, 200 GB de disco | Pede cartão no cadastro. Pode recolher máquina ociosa: uma das condições é CPU abaixo de 20% por 7 dias, e este site quase não usa CPU |
| **Render + Neon** | Render: 750 horas por mês. Neon: PostgreSQL com 1 GB, 100 horas de processamento e 5 GB de tráfego por mês, por projeto | O Render dorme após 15 minutos sem visita e leva cerca de 1 minuto para acordar. Exige adaptar o Docker: serviço gratuito não recebe tráfego de rede privada |
| **Render com o banco dele** | O mesmo | O PostgreSQL gratuito expira em 30 dias |
| **Google Cloud Run + Neon** | 2 milhões de requisições por mês | Cobra o que passar do limite, o tráfego gratuito é pequeno e exige adaptar o Docker |
| **Fly.io, Railway, Koyeb** | Só teste, crédito pequeno ou plano pago | Não servem como hospedagem gratuita permanente |
| **GitHub Pages** (onde está o portfólio) | Só arquivos estáticos | Não roda a API nem o banco |

O plano B é Render + Neon. A Oracle ganhou porque roda o projeto quase como está e o site fica sempre acordado.

## Fontes

- [Oracle: recursos Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
- [Oracle: conta gratuita, período de teste e cobrança](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm)
- [Oracle: reservas no cartão e mudança para conta paga](https://docs.oracle.com/en-us/iaas/Content/Billing/Tasks/changingpaymentmethod.htm)
- [Oracle: a região não muda](https://docs.oracle.com/en-us/iaas/Content/Identity/regions/managingregions.htm)
- [Oracle: orçamentos](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/budgetsoverview.htm)
- [Oracle: perguntas frequentes, sobre os cartões aceitos](https://www.oracle.com/cloud/free/faq/) (lida só por um resumo de busca antigo)
- [DuckDNS](https://www.duckdns.org/faqs.jsp)
- [Render: plano gratuito](https://render.com/docs/free)
- [Neon: planos](https://neon.com/docs/introduction/plans)
- [Google Cloud Run: preços](https://cloud.google.com/run/pricing)
- [Fly.io: preços](https://fly.io/docs/about/pricing/)
- [Comparação de planos gratuitos, setembro de 2026](https://flaviocopes.com/hosting-free-tiers/), usada para Railway e Koyeb, sem conferir nos sites oficiais
