# SSH key — generate it on **your** computer

Run this on your own laptop, not on the server and not in a web terminal.
The **private** file never leaves your machine; only the **public** one is uploaded.

## 1. Generate

**Linux / macOS**

```bash
ssh-keygen -t ed25519 -C "your-name-or-email"
```

Press Enter to accept `~/.ssh/id_ed25519`. Then choose a passphrase (recommended — it protects the key if your laptop is stolen).

**Windows (PowerShell)**

```powershell
ssh-keygen -t ed25519 -C "your-name-or-email"
# accepts C:\Users\<you>\.ssh\id_ed25519
```

You end up with two files:

| File | What it is | Where it goes |
|---|---|---|
| `id_ed25519` | private key | stays on your laptop, `chmod 600` |
| `id_ed25519.pub` | public key | pasted into Hostinger / the server |

## 2. Copy the public key

```bash
# macOS / Linux
cat ~/.ssh/id_ed25519.pub

# Windows PowerShell
Get-Content $HOME\.ssh\id_ed25519.pub
```

It looks like one long line:

```
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI... your-name-or-email
```

Copy **all of it**, including `ssh-ed25519` at the start.

## 3. Add it to the VPS

**During VPS creation (easiest).** The Hostinger wizard has an *SSH keys* step: paste the public key there. From then on you log in with the key, and password login can stay off.

Already created the VPS? Use the browser terminal in hPanel:

```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
nano ~/.ssh/authorized_keys      # paste the public key on one line, save
chmod 600 ~/.ssh/authorized_keys
```

## 4. Log in

```bash
ssh root@203.0.113.45          # replace with your VPS IPv4
```

First connection asks you to confirm the fingerprint — type `yes`.

To avoid typing the IP every time, add to `~/.ssh/config`:

```
Host avenore
    HostName 203.0.113.45
    User root
    IdentityFile ~/.ssh/id_ed25519
    IdentitiesOnly yes
```

Then simply:

```bash
ssh avenore
```

## 5. Troubleshooting

| Message | Fix |
|---|---|
| `Permission denied (publickey)` | The public key is not in `~/.ssh/authorized_keys`, or you pasted the private key by mistake |
| `WARNING: UNPROTECTED PRIVATE KEY FILE` | `chmod 600 ~/.ssh/id_ed25519` |
| `Connection refused` | Wrong IP, or SSH is not on port 22 — check the VPS panel |
| `Permission denied` after adding the key | Make sure the line in `authorized_keys` is one line and starts with `ssh-ed25519` |

## Notes

- Never share the file **without** `.pub`. Anyone with it can log in as you.
- Different laptops should have different keys. Remove a key from `authorized_keys` when a laptop is retired.
- Optional hardening once key login works: `PasswordAuthentication no` in `/etc/ssh/sshd_config`, then `systemctl restart ssh`.
