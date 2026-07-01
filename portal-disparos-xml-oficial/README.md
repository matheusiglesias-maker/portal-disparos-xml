# Portal Oficial de Disparos Automáticos de XML

Versão inicial para uso real com **frontend React** + **backend Node.js/Express** + **Microsoft Graph**.

## O que esta versão faz

- Importa múltiplos arquivos `.xml` via portal.
- Enfileira os arquivos para envio **1 a 1**.
- Envia todos para o mesmo e-mail informado na tela.
- Move arquivos enviados para `backend/storage/enviados`.
- Move arquivos com falha para `backend/storage/erros`.
- Mantém pendentes em `backend/storage/pendentes`.
- Exibe fila e status em tempo real por polling.
- Permite pausar, iniciar, reenviar erros e exportar log.

## Arquitetura

```text
frontend React -> backend Express -> Microsoft Graph sendMail -> Outlook/Microsoft 365
                              -> storage/pendentes
                              -> storage/enviados
                              -> storage/erros
```

## Pré-requisitos

- Node.js 18+
- Conta Microsoft 365/Exchange Online
- Aplicativo registrado no Microsoft Entra ID/Azure AD
- Permissão Microsoft Graph: `Mail.Send`
- Consentimento administrativo concedido

## Configuração no Microsoft Entra ID

1. Acesse Microsoft Entra ID > App registrations > New registration.
2. Copie:
   - Application/client ID
   - Directory/tenant ID
3. Crie um client secret.
4. Em API permissions, adicione Microsoft Graph > Application permissions > `Mail.Send`.
5. Clique em Grant admin consent.
6. Recomenda-se restringir o app à caixa postal remetente definida pela empresa.

## Instalação do backend

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

Edite o arquivo `.env`:

```env
PORT=3333
TENANT_ID=seu_tenant_id
CLIENT_ID=seu_client_id
CLIENT_SECRET=seu_client_secret
SENDER_EMAIL=conta.remetente@suaempresa.com
SAVE_TO_SENT_ITEMS=true
MAX_FILE_SIZE_MB=3
SEND_DELAY_MS=1000
```

## Instalação do frontend

```bash
cd frontend
npm install
npm run dev
```

Abra o endereço exibido pelo Vite, normalmente:

```text
http://localhost:5173
```

## Observações de produção

Para uso corporativo definitivo, recomenda-se:

- Hospedar backend em servidor interno, Azure App Service ou VM controlada.
- Usar Key Vault/secret manager para credenciais.
- Adicionar autenticação de usuários.
- Trocar fila em memória por banco de dados ou Redis/BullMQ.
- Salvar logs em banco ou storage corporativo.
- Aplicar política de retenção para XMLs enviados/erros.
