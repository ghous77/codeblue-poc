# Put Code Blue Journey on the internet (free, 24/7, no PC needed)

Host: **Render.com free web service**, deployed from GitHub.

## 1 · GitHub
Repo: https://github.com/ghous77/codeblue-poc. Media (videos and images) is **not** uploaded; those slots show "not available in the online copy".

## 2 · Render (one time)
1. Sign in at https://render.com with **"Sign in with GitHub"**.
2. Click **New → Blueprint**, pick the `codeblue-poc` repo, and Render reads `render.yaml`.
3. When it asks for **CB_PASSWORD**, type the password people will use. The user name is `codeblue`.
4. Click **Apply**. After 1–3 minutes the app is live at `https://codeblue-demo.onrender.com`. Render may add a suffix to the name.

| Page | Path |
|---|---|
| Journey (start here) | `/` |
| HMIS 2.0 web portal | `/hmis` |
| Mobile app | `/m` |
| Web + phones live | `/live` |

## 3 · Keep it awake (free)
The free plan sleeps after 15 min with no visits, and phones stop getting alarms while it sleeps. To prevent this:
1. Sign up at https://uptimerobot.com (free).
2. Add an **HTTP(s) monitor** for `https://<your-app>.onrender.com/healthz`, every **5 minutes**.
   `/healthz` needs no password.

## Limits of the free plan
- **Data resets** whenever Render restarts or redeploys the app, because the free plan has no disk. Expect that to happen every few days. It is fine for demos. For permanent records, upgrade to Starter (~$7/mo) and add a disk, with the env var `DATA_DIR=/var/data`.
- 512 MB RAM and a shared CPU. That is plenty for demos with a few dozen users.

## Updating later
After changes:
```
git add -A
git commit -m "update"
git push
```
Render redeploys automatically.

## Local use is unchanged
`Start Code Blue Journey.bat` still runs on http://localhost:4600 with no password. The password only switches on when `CB_PASSWORD` is set.
