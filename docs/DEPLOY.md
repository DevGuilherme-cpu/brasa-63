# Onde publicar de graça

Pesquisado em 31/12/2026. Limites gratuitos mudam: confira de novo no dia de publicar. Nada foi publicado ainda.

O site precisa de três coisas: entregar arquivos, rodar Python e um PostgreSQL que não expire.

| Opção | O que oferece de graça | Problema para este projeto |
|---|---|---|
| **Oracle Cloud Always Free** (máquina virtual) | 2 núcleos ARM, 12 GB de memória, 200 GB de disco | Pede cartão no cadastro. Pode recolher máquina ociosa: uma das condições é CPU abaixo de 20% por 7 dias, e este site quase não usa CPU |
| **Render + Neon** | Render: 750 horas por mês. Neon: PostgreSQL com 1 GB, 100 horas de processamento e 5 GB de tráfego por mês, por projeto | O Render dorme após 15 minutos sem visita e leva cerca de 1 minuto para acordar. Exige adaptar o Docker: serviço gratuito não recebe tráfego de rede privada |
| **Render com o banco dele** | O mesmo | O PostgreSQL gratuito expira em 30 dias |
| **Google Cloud Run + Neon** | 2 milhões de requisições por mês | Cobra o que passar do limite, o tráfego gratuito é pequeno e exige adaptar o Docker |
| **Fly.io, Railway, Koyeb** | Só teste, crédito pequeno ou plano pago | Não servem como hospedagem gratuita permanente |
| **GitHub Pages** (onde está o portfólio) | Só arquivos estáticos | Não roda a API nem o banco |

## Recomendação

**Oracle Cloud**, porque roda o `compose.yml` como está e o site fica sempre acordado. Quem recruta não espera um minuto para uma página abrir. Se o cadastro ou a máquina não derem certo, o plano B é Render + Neon.

As imagens usadas (Python, Node, Nginx e PostgreSQL) têm versão ARM, mas o projeto ainda não foi construído nem testado em ARM.

## O que falta para publicar na Oracle

1. Guilherme cria a conta e a máquina, e escolhe o endereço: domínio próprio ou subdomínio gratuito.
2. Liberar as portas 80 e 443 e instalar o Docker na máquina.
3. Colocar um proxy com HTTPS automático, como o Caddy, na frente do Nginx.
4. No `.env` do servidor: segredos novos, `DJANGO_HTTPS=1`, `DJANGO_ALLOWED_HOSTS` com o endereço, `TRUSTED_PROXY` com a rede do proxy e `COMPOSE_PROFILES=publico`.
5. Conferir no endereço real: HTTPS, login do painel, limite por visitante, Lighthouse e um celular de verdade.
6. Combinar uma cópia de segurança, ou aceitar que os dados são só de demonstração.

## Fontes

- [Oracle: recursos Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm)
- [Render: plano gratuito](https://render.com/docs/free)
- [Neon: planos](https://neon.com/docs/introduction/plans)
- [Google Cloud Run: preços](https://cloud.google.com/run/pricing)
- [Fly.io: preços](https://fly.io/docs/about/pricing/)
- [Comparação de planos gratuitos, setembro de 2026](https://flaviocopes.com/hosting-free-tiers/), usada para Railway e Koyeb, sem conferir nos sites oficiais
