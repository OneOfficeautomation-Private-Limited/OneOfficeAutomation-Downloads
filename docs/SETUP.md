# Setting up downloads.oneofficeautomation.com on the Hostinger VPS

These steps need you (accounts, DNS and the server's root login). They change nothing of the main website.

## 1. DNS in Hostinger hPanel

Domains > `oneofficeautomation.com` > DNS / Nameservers > Manage DNS records: an **A** record `downloads` pointing at the VPS IP
address (the same as the main site's `@` record). Check from your PC: `nslookup downloads.oneofficeautomation.com`.

## 2. On the VPS (root, once)

```
git clone https://github.com/OneOfficeautomation-Private-Limited/OneOfficeAutomation-Downloads
cd OneOfficeAutomation-Downloads/deploy/vps
sudo bash setup-portals.sh downloads
sudo certbot --nginx -d downloads.oneofficeautomation.com
```

Later changes to the setup: `git pull` in that folder and run `setup-portals.sh downloads` again (it only adds what is missing).

## 3. GitHub secrets (OneOfficeAutomation-Downloads > Settings > Secrets and variables > Actions)

The same values as the main website's deploy secrets (the same server and `deploy` user):

| Secret | Value |
|---|---|
| `VPS_HOST` | the server's IP address or host name |
| `VPS_USER` | `deploy` |
| `VPS_SSH_KEY` | the private deploy key (the main site's, or a new one added to `/home/deploy/.ssh/authorized_keys`) |
| `VPS_KNOWN_HOSTS` | output of `ssh-keyscan -p 22 <VPS_HOST>` |
| `VPS_PORT` | only if SSH is not on port 22 |

## 4. First deployment

Actions > **Deploy downloads** > Run workflow > `deploy`. Then open https://downloads.oneofficeautomation.com.
After that it refreshes itself every hour when a new release appears.

## Going back

Actions > Deploy downloads > Run workflow > `rollback` (empty: the release before; or a release id from the log).
On the server: `sudo -u deploy /srv/portals/bin/rollback-static.sh downloads`.
