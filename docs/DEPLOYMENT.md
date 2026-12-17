# Deploying SuperLink HRMS (VPS, Jenkins, Docker)

The stack runs as the Docker Compose project **`superlink-hrms`**, so its containers, network and volumes never clash with other projects on the server.

| Container | Purpose | Host port |
|---|---|---|
| `superlink-hrms-client-1` | Web app (nginx). It also forwards `/api` to the API. | **2100** (change with `HRMS_WEB_PORT`) |
| `superlink-hrms-server-1` | API | none, internal only |
| `superlink-hrms-db-1` | PostgreSQL 18 | none, internal only |
| `superlink-hrms-migrate-1` | Runs once per deploy: applies migrations and creates the Super Admin | none |

Port 2100 is free on the current VPS. The ports already taken there are 2000, 3000, 3080, 5000–5004, 5050, 7080, 9081, 18443, 19443 and the databases on 35432, 45432, 55432 and 65432.

## One-time setup

1. **Jenkins can run Docker.** On the VPS, add the `jenkins` user to the `docker` group, then restart Jenkins. Check that `docker compose version` works as that user.
2. **Create the settings file.** Copy `.env.production.example`, fill it in, and generate each secret with `openssl rand -base64 48`.
   - `APP_PUBLIC_URL`: the address people will open, for example `http://<server-ip>:2100` or `https://hrms.yourdomain.com`. Write it exactly as people type it: the sign-in cookie is marked Secure only when this starts with `https://`. Over plain http, sign-in works but passwords and sessions travel unencrypted, so use a domain with HTTPS (below) for real use.
   - `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD`: **your Super Admin Gmail address and a strong password.** This is the company's Super Admin. There is no demo data.
   - `BOOTSTRAP_PLATFORM_ADMIN_EMAIL` / `BOOTSTRAP_PLATFORM_ADMIN_PASSWORD`: the Platform Admin, who approves companies that sign up. Use a different email. Leave both empty to skip.
   - `BOOTSTRAP_COMPANY_NAME`: the first company's name on a fresh install (an existing install keeps its saved name).
3. **Put the settings file on the server** at `/opt/superlink-hrms/.env`, readable only by Jenkins:
   ```bash
   sudo mkdir -p /opt/superlink-hrms
   sudo mv superlink-hrms.env /opt/superlink-hrms/.env
   sudo chown jenkins:jenkins /opt/superlink-hrms/.env
   sudo chmod 600 /opt/superlink-hrms/.env
   ```
   No Jenkins credentials are needed. A different path can be given in the job's `ENV_FILE` parameter.
4. **Create the Jenkins job.** Choose *New Item → Pipeline*. Under *Pipeline script from SCM*, set Git to `https://github.com/vimalraj1112/HRMS.git`, the branch to `main` and the script path to `Jenkinsfile`. If the repository is private, add your GitHub credentials.
5. **Run *Build*.** Leave **RUN_SEED unticked.** It only loads the demo company.

The pipeline does the following:
1. Checks out the code.
2. Copies the settings file into place.
3. Builds both images. This fails on any type error.
4. Runs `docker compose up -d`.
5. Waits for `http://127.0.0.1:2100/api/v1/health` to respond.

Then open the app and sign in with the Super Admin Gmail address.

## Every later deploy

Run the job again. Migrations apply automatically, and the database and uploaded files are kept in Docker volumes (`superlink-hrms_db-data` and `superlink-hrms_uploads`). The Super Admin account is never changed by a deploy.

## Optional: a domain with HTTPS

If Caddy or nginx on the host handles your domains:
1. Point the domain at `127.0.0.1:2100`.
2. In the settings file, set `HRMS_BIND_ADDRESS=127.0.0.1` so the port is no longer public, and set `TRUST_PROXY_HOPS=2`.
3. Set `APP_PUBLIC_URL` to the `https://` address.

Caddy example:

```
hrms.yourdomain.com {
  reverse_proxy 127.0.0.1:2100
}
```

## After the first sign-in

- **Settings → Email delivery:** choose SMTP or Brevo so password resets and alerts work.
- **Set up the company:** departments, designations, leave types and shifts.
- **Add employees:** add them by hand, or use **Support → Import data** with the Excel templates.

## Useful commands (on the VPS, in the Jenkins workspace)

```bash
docker compose -p superlink-hrms ps
docker compose -p superlink-hrms logs -f server
# Database backup
docker exec superlink-hrms-db-1 pg_dump -U hrms superlink_hrms | gzip > hrms-$(date +%F).sql.gz
```
