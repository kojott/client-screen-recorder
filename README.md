<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/logo-dark.svg">
    <img src="docs/img/logo-light.svg" alt="Client Screen Recorder" width="440">
  </picture>
</p>

<p align="center">
  <b>Send a client a link. They record their screen and voice in the browser. The video lands on your own server.</b><br>
  No install and no account for them. One PHP file or one Docker container for you.
</p>

<p align="center">
  <img src="docs/demo.webp" alt="You create a link, the client opens it, records the screen with their voice and face in the corner, sends it, and you both get a link to watch it" width="740"><br>
  <a href="docs/demo.mp4">Watch as MP4</a> &nbsp;|&nbsp; <a href="README.cs.md">Česky</a>
</p>

## Quick start

**With Docker**

```sh
docker run -d --name recorder --restart unless-stopped -p 8080:8080 \
  -v recorder-data:/data -e CSR_PASSWORD='CHANGE-ME' ghcr.io/kojott/client-screen-recorder
```

Put your own password of at least 12 characters in place of `CHANGE-ME`; the recorder refuses to start working with a shorter one. Open `http://localhost:8080/?admin`, sign in and create the first link.

**On ordinary web hosting, without Docker**

1. Download [`recorder.php`](https://github.com/kojott/client-screen-recorder/releases/latest/download/recorder.php) and upload it to your website, for example to a new folder `record`.
2. Open its **https://** address in the browser, choose a password and download the small settings file it makes for you.
3. Upload that file next to `recorder.php`, then open `recorder.php?admin` and sign in.

It needs PHP 8.1 or newer and nothing else: no database, no command line. The uploaded settings file is how the recorder knows the website is yours, so a stranger who opens the page before you cannot take it over.

> [!IMPORTANT]
> Your clients need an address that starts with **https://**. Browsers allow the microphone and the screen only there, and on `localhost` for trying it out.

## What it looks like

| The client gets ready | The client is done |
|---|---|
| ![Recorder with the microphone level, camera corner and size](docs/img/recorder.png) | ![Sent page with a link to the recording](docs/img/sent.png) |
| **You watch it** | **Your links and recordings** |
| ![Player in dark mode](docs/img/player-dark.png) | ![List of client links and recordings](docs/img/owner.png) |

It follows the light or dark setting of the visitor's system, works with the keyboard and is labelled for screen readers, and the player fits a phone. English and Czech are included, chosen by the browser, with a switch at the bottom of each page.

## Why it exists

"The button does not work" is a hard message to act on. A two-minute video of the client clicking and explaining is an easy one. Clients rarely make such a video, because they would have to pick a tool, install it, sign up and find a way to send you the file. Here they click a link.

The recordings are often of unfinished work, client data and people's faces. So they go straight from the client's browser to your server and nowhere else.

## How it works for the client

1. They turn on the microphone and see a circle grow with their voice, so they know they can be heard.
2. Their camera is switched on unless they turn it off; the browser asks first. They pick the corner and size, and see exactly how it will look in the video.
3. They choose a tab, a window or the whole screen, and talk.
4. They watch the result, add a note and click Send. Until then nothing has left their computer.
5. They get a link to the video. So do you, in your list.

If the connection drops while sending, the recorder keeps trying. If the server stays down, the client can click Send again later, which goes on where it stopped, or save the video to their computer.

## Settings

All of them are optional except the password. On web hosting they are in `csr-config.php`, in Docker they are environment variables.

| `csr-config.php` | Docker | Default | Meaning |
|---|---|---|---|
| `password_hash` | `CSR_PASSWORD` | none | Your password. The file holds only its hash, which the setup page makes. Docker takes the password itself, or a hash in `CSR_PASSWORD_HASH`. |
| `title` | `CSR_TITLE` | Client Screen Recorder | The name in the header. |
| `accent` | `CSR_ACCENT` | `#ffb81c` | Your colour. The colour of the text on it adjusts by itself. |
| `logo` | `CSR_LOGO` | the recorder's mark | A local SVG, PNG, JPG or WebP file up to 512 kB, such as `logo.svg` next to `recorder.php`, or `/data/logo.svg` in Docker. |
| `lang` | `CSR_LANG` | `auto` | `auto` follows the visitor's browser. `en` or `cs` sets the language for everyone who has not switched it. |
| `data_dir` | set to `/data` | `csr-data` next to the file | Where recordings are stored. |
| `max_file_mb` | `CSR_MAX_FILE_MB` | 1500 | The largest recording. At the usual quality 1500 MB is over an hour. |
| `max_link_mb` | `CSR_MAX_LINK_MB` | 20000 | Space for all recordings of one link. One link also takes at most 500 recordings. |
| `email` | not available | none | Where to announce a new recording. Uses PHP `mail()`, so the server must be able to send e-mail. |

Client pages carry no advertisement for this project. With your title, logo and colour, they are yours.

### Automatic face centring

The camera circle can find the client's face and keep it in the middle. The Docker image does this out of the box. On web hosting it is an optional extra, because the detection library is much larger than the recorder: download [`csr-face.zip`](https://github.com/kojott/client-screen-recorder/releases/latest/download/csr-face.zip), unpack it and upload the folder `csr-face` next to `recorder.php`. Without it the circle shows the middle of the picture and the client can drag it.

The detection runs in the client's browser. Nothing is sent anywhere.

## Running it on a real server

### Docker with automatic https

[`docs/docker-compose.yml`](docs/docker-compose.yml) runs the recorder behind [Caddy](https://caddyserver.com), which gets the certificate for you. Point a domain to the server, change the domain and the password in the file and run:

```sh
docker compose up -d
```

### Behind your own proxy, in a folder of an existing website

No setting is needed, the recorder works out its address by itself. If the proxy is on the same server, publish the port with `-p 127.0.0.1:8080:8080`, so that nobody can go around it.

nginx ([`docs/nginx-proxy.conf`](docs/nginx-proxy.conf)):

```nginx
location /record/ {
    proxy_pass http://127.0.0.1:8080/;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 2m;
    access_log off;    # addresses contain secret codes
}
```

Caddy ([`docs/Caddyfile`](docs/Caddyfile)):

```
example.com {
	redir /record /record/
	handle_path /record/* {
		reverse_proxy 127.0.0.1:8080
	}
}
```

### Your own folder instead of a Docker volume

Create the folder first and run the container as its owner. If you are root, run `chown 1000:1000 recordings` instead and leave out `--user`.

```sh
mkdir recordings
docker run -d --name recorder -p 8080:8080 --user "$(id -u):$(id -g)" \
  -v "$PWD/recordings:/data" -e CSR_PASSWORD='CHANGE-ME' ghcr.io/kojott/client-screen-recorder
```

### Backup, update, deleting

- **Back up a Docker volume:**
  ```sh
  docker run --rm -v recorder-data:/data:ro -v "$PWD":/backup alpine tar czf /backup/recordings.tar.gz -C /data .
  ```
  With Docker Compose:
  ```sh
  docker compose exec -T recorder tar czf - -C /data . > recordings.tar.gz
  ```
  On web hosting, download the folder `csr-data`.
- **Restore:** unpack the backup into an empty volume or folder before the recorder starts there for the first time. If it has already started, delete the new folder with the long random name first; with two of them it stops and says so.
- **Update:** replace `recorder.php` with the new one, or pull the new image, run `docker rm -f recorder` and repeat your `docker run` command (Compose: `docker compose pull && docker compose up -d`). Settings, links and recordings stay.
- **Delete a recording:** there is no button for it yet. Open Details under the recording to see its file name, then delete that file and the `.json` file of the same name. The path starts inside the folder with the long random name; in Docker, `docker exec recorder sh -c 'rm /data/*/r/FOLDER/NAME.*'` does it. Its link stops working at once. Deleting a client link in the list only stops new recordings.
- **Forgotten password:** rename `csr-config.php` to `csr-config-old.php`, make a new one on the recorder's page, copy its `password_hash` line into the old file and give that its original name back. Keep the ending `.php`: the server would show a file ending in `.bak` or `.txt` to anyone. In Docker, `docker rm -f recorder` and repeat `docker run` with another `CSR_PASSWORD`.

## Security and privacy

- **First start.** Without a password the recorder does nothing and stores nothing. There is no default password.
- **Links.** Client links and video links contain 128 random bits. Whoever has a link can use it, there is no further check, so treat the links as you would the videos.
- **Files on the disk.** Everything is stored under a folder with a random name that only PHP knows. This protects the recordings even on nginx, which ignores `.htaccess`, and even if the server lists folders. If your hosting lets you, set `data_dir` to a folder outside the website anyway: then no mistake in the server's settings can expose them.
- **Sign-in.** Wrong passwords are slowed down to one attempt per two seconds for everyone together. There is no lockout, so nobody can lock you out. While someone keeps guessing, signing in may take you several tries, and a steady flood of guesses can keep new sign-ins out until it stops. If you are already signed in, you stay signed in, and clients can go on recording and sending. Signing out ends the sign-in on all your devices.
- **What it accepts.** Only WebM and MP4 content, up to your limits. It always leaves 2 GB of the disk free (5 % on a small disk). Some shared hosts report the free space of the whole server, there only `max_link_mb` protects your quota.
- **Other servers.** The pages load nothing from anywhere else: no fonts, no statistics, no CDN. A strict Content Security Policy enforces that.
- **What is stored.** The video, the client's note, the time, and what the browser says about itself: its name, version and the operating system. No IP address. Your web server's own log may contain addresses with the codes, as well as IP addresses; the Docker image keeps neither in its log.
- **Encryption.** Recordings are not encrypted on the disk.

Recordings may contain personal data. Telling clients about it and deleting old recordings is up to you.

Found a security problem? Please use *Security > Report a vulnerability* on GitHub instead of a public issue.

## What it cannot do

- **Recording works on a computer in Chrome.** Edge uses the same engine but has not been tested. In Firefox and Safari the client is let in with a warning: there is no camera and recording has not been tested.
- **Phones and tablets only play.** They cannot record the screen, so the page offers to copy the link for a computer.
- **Older iPhones may not play the videos.** They are usually WebM. The page then offers a download. Playback on an iPhone has not been tested.
- **It records the microphone, not the sound of the computer.**
- There is no editing, no transcript, no comments and only one owner account.

## How it compares

Checked on 22 December 2026 on the pages linked below. Plans change, so look before you decide.

| | What the client needs | Free plan | Where the video ends up |
|---|---|---|---|
| **Client Screen Recorder** | a link | everything, limited by your disk | your server |
| [Zight](https://zight.com/pricing) | a link, "no account and no install" | 5 requests a month, 5 minutes each | their service |
| [NeetoRecord](https://help.neetorecord.com/articles/request-a-recording) | a link for one use, no account | [200 videos a month, 15 minutes each](https://www.neetorecord.com/neetorecord/pricing) | their service |
| [Screendesk](https://docs.screendesk.io/request-screen-recording/request-a-recording) | a link, no install and no account | [10 recordings a month, kept 30 days](https://screendesk.io/pricing) | their service |
| [Jam](https://jam.dev/pricing) | a link, no install | 5 recording links, 5 minutes each | their service |

Good open source recorders such as [Cap](https://github.com/CapSoftware/Cap), [Screenity](https://github.com/alyssaxuu/screenity) and [SendRec](https://github.com/sendrec/sendrec) are made for recording yourself and do far more in that role. Their descriptions do not mention a link through which somebody else records for you.

**Choose a hosted service** if you do not want to run anything, or need editing, transcripts or work in a team. **Choose this** if you want the videos on your own server and a client who needs only a link.

## When something does not work

| What you see | What to do |
|---|---|
| "needs PHP 8.1 or newer" | Change the PHP version in your hosting control panel. |
| "Recordings cannot be stored" | The web server cannot write to the folder with `recorder.php`. Allow it, or create `csr-data` there and allow writing to that. After restoring a backup, see [Restore](#backup-update-deleting). In Docker, see [your own folder](#your-own-folder-instead-of-a-docker-volume). |
| "This website does not allow the microphone or the screen" | The web server sends a `Permissions-Policy` header that forbids it. Allow `microphone`, `camera` and `display-capture` for this address. |
| On a Mac, recording does not start | Allow screen recording for the browser in System Settings > Privacy & Security. |
| New settings do not show | PHP can keep the old file for a few seconds. Wait and reload. |

## Development

Plain PHP and JavaScript, no framework and no dependencies. Run it from the source:

```sh
CSR_PASSWORD='my-own-long-password' php -S localhost:8080 src/index.php
```

Build the single file and the image from the same source:

```sh
php tools/build.php                                               # dist/recorder.php
docker build -f docker/Dockerfile -t client-screen-recorder .     # the image, with that file inside
```

The tests record in a real Chrome against throwaway containers: the single file on Apache and on nginx, and the Docker image. They need Docker, Chrome, PHP, Node and ffmpeg.

```sh
cd tests
npm ci
npm test                       # everything
npm test -- flow guessing      # only some scenarios
```

`node tools/demo/make.mjs` makes the video and pictures on this page from the running product.

**Add a language:** copy `src/lang/en.json` to, say, `src/lang/de.json`, translate the texts and build. The switch, the choice by browser and the dates work by themselves.

## Licence

[MIT](LICENSE). The face detection in the Docker image and in `csr-face.zip` is Google's MediaPipe under Apache 2.0, the font is Familjen Grotesk under the SIL Open Font License. Details in [THIRD_PARTY.md](THIRD_PARTY.md).
