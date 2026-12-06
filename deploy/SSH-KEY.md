# SSH key — generate it on **your** computer

Run this on your own laptop, not on the server and not in a web terminal.
The **private** file never leaves your machine; only the **public** one is uploaded.

## 0. The Hostinger wizard screen ("Secure your VPS access")

You are asked for two things: a **root password** (required) and an **SSH key** (optional).

### Root password

The panel enforces: 12–50 characters, at least one uppercase, one lowercase and one number, **only latin letters**, and only these symbols: `- ( ) _ . & @ ? # / +`. Symbols like `!`, `$`, `%`, `*`, `=` are rejected — which is why hand-typing one usually fails.

**Click Generate.** It makes a compliant password instantly.

Then, before you click anything else:

1. Click the eye icon to reveal it.
2. Copy it into a password manager (Bitwarden, 1Password, or your browser's password manager). Do **not** keep it only in a note on the same laptop.
3. Do not paste it into chat, email or a ticket.

If you lose it, Hostinger can reset the root password from the VPS dashboard — you are not locked out permanently.

### SSH key (optional, recommended)

Click **Add key** and paste the **public** key from step 1 below — the whole line starting with `ssh-ed25519`, nothing else.

Already past this screen? Skip it. Log in with the root password and add the key later from the VPS dashboard, or from inside the server with `nano ~/.ssh/authorized_keys`.

## 1. Generate

**Linux / macOS**

```bash
ssh-keygen -t ed25519 -C "your-name-or-email"
```

Press Enter to accept `~/.ssh/id_ed25519`. Then choose a passphrase (recommended — it protects the key if your laptop is stolen).

### What the passphrase is

`ssh-keygen` asks: *Enter passphrase (empty for no passphrase)*.

The passphrase **encrypts the private key file on your disk**. It is not the server's root password and it is never sent anywhere — it only unlocks `~/.ssh/id_ed25519` before your computer uses it to prove who you are.

| | With a passphrase | Without (empty) |
|---|---|---|
| Private key file on stolen laptop | useless without the passphrase | anyone can log into your server |
| Typing it | once per session (see `ssh-agent` below) | never |
| Recommended | **yes, for a server that goes on the internet** | only for a throwaway test machine |

A good passphrase is a few words, not a random string: `purple-tractor-eats-mango` is strong and you will not forget it. It is a different secret from the VPS root password — do not reuse that one.

Forgot it? There is no recovery: generate a new key, add the new public key to the server, and delete the old one from `~/.ssh/authorized_keys`.

**Enter passphrase (empty for no passphrase):**

```powershell
ssh-keygen -t ed25519 -C "your-name-or-email"
# accepts C:\Users\<you>\.ssh\id_ed25519
```

**Copy the public key straight to the clipboard** (so you can paste it into *Add key*):

```powershell
# Windows PowerShell — generate, then copy the public key
ssh-keygen -t ed25519 -C "avenore"
Get-Content $HOME\.ssh\id_ed25519.pub | Set-Clipboard
```
```bash
# macOS / Linux — generate, then copy the public key
ssh-keygen -t ed25519 -C "avenore"
pbcopy < ~/.ssh/id_ed25519.pub        # macOS
xclip -sel clip < ~/.ssh/id_ed25519.pub   # Linux with xclip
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

## 2b. Filling in the "Add SSH key" form

Hostinger (and GitHub, and every other host) asks for two fields. They are unrelated to each other:

| Field | What to put | Example |
|---|---|---|
| **Name** / Label / Title | Anything that helps **you** remember which machine the key is on. It is just a label — the server never uses it. | `rahul-laptop`, `office-dell`, `avenore-admin` |
| **SSH key content** / Public key | The **whole single line** from `id_ed25519.pub`, starting with `ssh-ed25519` | `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI… rahul-laptop` |

The content line has exactly three space-separated parts:

```
ssh-ed25519  AAAAC3NzaC1lZDI1NTE5AAAAIF8I8VwTTKxBGplGQ40+nAazemP2417oNh90EailpWG2  rahul-laptop
└── type ──┘  └──────────────────── key data (one long token) ─────────────────────┘  └─ comment ─┘
```

- Keep the trailing comment — it is only a label, harmless either way.
- One line. If it wrapped across lines when copying, delete the line breaks.
- No `-----BEGIN…` header. If the text starts with `-----BEGIN OPENSSH PRIVATE KEY-----` you have opened the **private** file by mistake: stop, close it, and use the `.pub` one.

**Check before pasting:** the content must be one line and end with `.pub`'s comment. A quick sanity test on your laptop:

```bash
grep -c "BEGIN OPENSSH PRIVATE" ~/.ssh/id_ed25519.pub    # must print 0
head -c 11 ~/.ssh/id_ed25519.pub                         # must print ssh-ed25519
```

### "SSH key is not valid" — the fingerprint mistake

A key has two representations, and only one of them can be pasted into a form:

| What you have | Looks like | Paste into the form? |
|---|---|---|
| **Fingerprint** | `SHA256:LuB8Kr1pZKZiZafOTr+/8bx3CfeTe21hVZUkkkk…` | ❌ no — it is a short hash used to *identify* a key, not the key |
| **Public key** | `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI… comment` | ✅ this is the one |

Rules of thumb: a public key is ~70–100 characters and starts with `ssh-ed25519 ` (or `ssh-rsa `). A fingerprint starts with `SHA256:`, `MD5:` or `AAAA`, is ~43 characters, and often appears in pairs like `256 SHA256:… (ED25519)`. Panels show fingerprints on the *list* of existing keys; the *content* field wants the long line.

Get the correct line on your laptop:

```bash
cat ~/.ssh/id_ed25519.pub          # macOS / Linux
Get-Content $HOME\.ssh\id_ed25519.pub   # Windows PowerShell
```

If you already pasted a fingerprint, just clear the field and paste the `ssh-ed25519 …` line instead — nothing is broken.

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

Typing the passphrase every time gets old. Unlock the key once per session:

```bash
eval "$(ssh-agent -s)"
ssh-add ~/.ssh/id_ed25519          # asks for the passphrase once
ssh root@203.0.113.45              # no prompt now
```

On macOS the keychain remembers it: `ssh-add --apple-use-keychain ~/.ssh/id_ed25519`.
On Windows, the OpenSSH Authentication Agent service does the same — enable it once in `services.msc`, then `ssh-add`.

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
