# Azure App Service Deployment Guide (LogiPulse TMS)

This guide walks through hosting both `apps/api-backend` (.NET 8) and `apps/web-admin` (Next.js 16) on **Azure App Service (Linux)** using the GitHub Actions workflows already added in `.github/workflows/`.

---

## 1. Prerequisites
1. An Azure account (`https://portal.azure.com`).
2. Your PostgreSQL connection string (keep your existing Neon DB or create **Azure Database for PostgreSQL – Flexible Server** with database `TMSSAAS`).
3. An **Azure Storage Account** (for persistent POD/document uploads).

---

## 2. Create Azure Resources (One-Time Portal Setup)

### A. Resource Group & Storage Account
1. In Azure Portal, search **Resource groups** → **Create** (e.g. `rg-logipulse-prod`, region `Central India` or `Southeast Asia` near your Neon DB).
2. Inside that Resource Group, click **+ Create** → search **Storage account** → **Create** (Standard LRS).
3. After creation, open the Storage Account → **Security + networking → Access keys** → copy **Connection string** (this is `AZURE_STORAGE_CONNECTION_STRING`).

### B. Backend Web App (`apps/api-backend`)
1. Search **App Services** → **Create** → **Web App**.
2. Configure:
   - **Resource Group**: `rg-logipulse-prod`
   - **Name**: e.g. `logipulse-api` (`https://logipulse-api.azurewebsites.net`)
   - **Publish**: `Code`
   - **Runtime stack**: `.NET 8 (LTS)`
   - **Operating System**: `Linux`
   - **Pricing Plan**: `Basic B1` (or `B2` for production traffic)
3. After creation, go to **Settings → Environment variables → App settings** and add:
   - `ASPNETCORE_ENVIRONMENT` = `Production`
   - `DB_CONNECTION` = your Neon/Azure PostgreSQL connection string
   - `JWT_KEY` = a strong random secret (32+ characters)
   - `FRONTEND_BASE_URL` = `https://<your-frontend-name>.azurewebsites.net`
   - `ALLOWED_ORIGINS` = `https://<your-frontend-name>.azurewebsites.net`
   - `AZURE_STORAGE_CONNECTION_STRING` = the Storage Account connection string from step 2A
   - `AZURE_STORAGE_CONTAINER` = `tms-documents`
   - `RAZORPAY_KEY_ID` = your Razorpay Key ID
   - `RAZORPAY_KEY_SECRET` = your Razorpay Key Secret
   - `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_ACCESS_TOKEN` (if using WhatsApp Cloud API)
4. On the Backend Web App Overview page, click **Download publish profile**.

### C. Frontend Web App (`apps/web-admin`)
1. Create a second **Web App** in the **same Resource Group & App Service Plan** (so you pay for only one plan):
   - **Name**: e.g. `logipulse-web` (`https://logipulse-web.azurewebsites.net`)
   - **Publish**: `Code`
   - **Runtime stack**: `Node 22 LTS`
   - **Operating System**: `Linux`
2. Go to **Settings → Configuration → General settings** and set **Startup Command** to:
   ```text
   node server.js
   ```
   *(The GitHub Actions workflow packages Next.js in `standalone` mode, which serves via `server.js`.)*
3. Go to **Settings → Environment variables → App settings** and add:
   - `INTERNAL_API_URL` = `https://<your-backend-name>.azurewebsites.net/api`
   - `NEXT_PUBLIC_API_URL` = `https://<your-backend-name>.azurewebsites.net/api`
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID` = your Razorpay Key ID
   - `PORT` = `8080`
4. On the Frontend Web App Overview page, click **Download publish profile**.

---

## 3. Configure GitHub Secrets & Variables

In your GitHub repository → **Settings → Secrets and variables → Actions**:

### Secrets
- `AZURE_BACKEND_PUBLISH_PROFILE` = full XML contents of the Backend publish profile file
- `AZURE_FRONTEND_PUBLISH_PROFILE` = full XML contents of the Frontend publish profile file

### Variables
- `AZURE_BACKEND_APP_NAME` = `<your-backend-name>` (e.g. `logipulse-api`)
- `AZURE_FRONTEND_APP_NAME` = `<your-frontend-name>` (e.g. `logipulse-web`)
- `NEXT_PUBLIC_API_URL` = `https://<your-backend-name>.azurewebsites.net/api`
- `NEXT_PUBLIC_RAZORPAY_KEY_ID` = your Razorpay Key ID

---

## 4. Deploy & Verify
1. Push your merged code to `main` (or manually trigger **Actions → Deploy Backend API / Deploy Frontend Web Admin → Run workflow**).
2. Verify backend health: `https://<your-backend-name>.azurewebsites.net/health` → `{"status":"healthy",...}`.
3. Open `https://<your-frontend-name>.azurewebsites.net` and verify login, trips, invoice PDF, Razorpay checkout, and POD upload (which now persists in Azure Blob Storage).
4. If using `apps/mobile-driver`, update `EXPO_PUBLIC_API_URL` in `apps/mobile-driver/.env` to `https://<your-backend-name>.azurewebsites.net/api`.
