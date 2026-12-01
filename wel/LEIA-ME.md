# WeL Barbearia: site + API

## Rodar no computador
1. Instale o Node 20.6 ou mais novo.
2. `cp .env.example .env` e preencha.
3. `npm install` e depois `npm run local`
4. Abra http://localhost:3000

## Colocar no ar
Suba esta pasta em Render, Railway, Fly.io ou uma VPS. Comando de início: `npm start`.
As variáveis do `.env.example` vão no painel da hospedagem.
Os agendamentos ficam em `data/agendamentos.json`: use um disco persistente, senão somem a cada deploy.

## Aviso no WhatsApp do barbeiro (Cloud API da Meta)
1. Crie um app em developers.facebook.com e adicione o produto WhatsApp.
2. Copie o token (`WHATSAPP_TOKEN`) e o ID do número (`WHATSAPP_PHONE_ID`).
3. Coloque os números dos barbeiros em `BARBER_NUMBERS`.
Atenção: texto livre só chega se o barbeiro tiver mandado mensagem para o número da API nas últimas 24 h.
Para avisar a qualquer hora, crie um modelo (template) com 5 variáveis (nome, serviço, data, hora, telefone) e coloque o nome em `WHATSAPP_TEMPLATE`.

## Painel do barbeiro (por enquanto, via terminal)
Listar:   `curl -H "Authorization: Bearer SEU_TOKEN" https://SEU-SITE/api/admin/agendamentos?data=2026-12-05`
Cancelar: `curl -X DELETE -H "Authorization: Bearer SEU_TOKEN" https://SEU-SITE/api/admin/agendamentos/ID`
(cancelar libera o horário de novo)

## Rotas
- GET  /api/horarios?data=AAAA-MM-DD  → horários e quais estão ocupados
- POST /api/agendamentos              → {servico, data, hora, nome, telefone}; 409 se o horário já foi pego
