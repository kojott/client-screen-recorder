<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/logo-dark.svg">
    <img src="docs/img/logo-light.svg" alt="Client Screen Recorder" width="440">
  </picture>
</p>

<p align="center">
  <b>Pošlete klientovi odkaz. V prohlížeči nahraje obrazovku a svůj hlas. Video přistane na vašem vlastním serveru.</b><br>
  Klient nic neinstaluje a nikde se neregistruje. Vám stačí jeden soubor PHP nebo jeden kontejner Docker.
</p>

<p align="center">
  <img src="docs/demo.webp" alt="Vytvoříte odkaz, klient ho otevře, nahraje obrazovku s hlasem a obličejem v rohu, odešle ji a oba dostanete odkaz na přehrání" width="740"><br>
  <a href="docs/demo.mp4">Přehrát jako MP4</a> &nbsp;|&nbsp; <a href="README.md">English</a>
</p>

## Rychlý začátek

**S Dockerem**

```sh
docker run -d --name recorder --restart unless-stopped -p 8080:8080 \
  -v recorder-data:/data -e CSR_PASSWORD='CHANGE-ME' ghcr.io/kojott/client-screen-recorder
```

Místo `CHANGE-ME` napište vlastní heslo, aspoň 12 znaků. S kratším nahrávač nezačne pracovat. Otevřete `http://localhost:8080/?admin`, přihlaste se a vytvořte první odkaz.

**Na běžném webhostingu, bez Dockeru**

1. Stáhněte [`recorder.php`](https://github.com/kojott/client-screen-recorder/releases/latest/download/recorder.php) a nahrajte ho na svůj web, třeba do nové složky `record`.
2. Otevřete v prohlížeči jeho adresu s **https://**, zvolte heslo a stáhněte malý soubor s nastavením, který vám připraví.
3. Soubor nahrajte vedle `recorder.php`, otevřete `recorder.php?admin` a přihlaste se.

Stačí PHP 8.1 nebo novější. Nepotřebujete databázi ani příkazovou řádku. Podle nahraného souboru s nastavením nahrávač pozná, že je web váš. Kdyby stránku před vámi otevřel někdo cizí, převzít ji nemůže.

> [!IMPORTANT]
> Klienti potřebují adresu, která začíná **https://**. Jinde prohlížeče mikrofon ani obrazovku nepovolí. Výjimkou je `localhost`, kde si nahrávač můžete vyzkoušet.

## Jak to vypadá

| Klient se připravuje | Klient má hotovo |
|---|---|
| ![Nahrávač s hlasitostí mikrofonu a volbou místa kamery](docs/img/recorder-cs.png) | ![Stránka po odeslání s odkazem na nahrávku](docs/img/sent.png) |
| **Vy se díváte** | **Vaše odkazy a nahrávky** |
| ![Přehrávač v tmavém režimu](docs/img/player-dark.png) | ![Seznam odkazů pro klienty a nahrávek](docs/img/owner.png) |

Vzhled se řídí světlým nebo tmavým nastavením systému, všechno jde ovládat klávesnicí, prvky mají popisky pro čtečky obrazovky a přehrávač se vejde na telefon. Angličtina a čeština jsou součástí, jazyk se vybere podle prohlížeče a dole na každé stránce se dá přepnout.

## Proč to vzniklo

Se zprávou „tlačítko nefunguje“ se těžko něco dělá. S dvouminutovým videem, kde klient kliká a vysvětluje, snadno. Jenže klient takové video málokdy natočí: musel by si vybrat nástroj, nainstalovat ho, zaregistrovat se a vymyslet, jak vám soubor poslat. Tady klikne na odkaz.

Na nahrávkách bývá rozdělaná práce, údaje klientů a obličeje. Proto jdou z prohlížeče klienta rovnou na váš server a nikam jinam.

## Jak to probíhá u klienta

1. Zapne mikrofon a vidí kolečko, které roste s jeho hlasem. Ví tedy, že je slyšet.
2. Kamera je předem zapnutá, prohlížeč se ale nejdřív zeptá a klient ji může vypnout. Vybere roh a velikost a hned vidí, jak bude ve videu vypadat.
3. Vybere panel, okno nebo celou obrazovku a mluví.
4. Nahrávku si přehraje, připíše poznámku a klikne na Odeslat. Do té chvíle z jeho počítače nic neodešlo.
5. Dostane odkaz na video. Vy ho máte ve svém seznamu.

Když při odesílání vypadne spojení, nahrávač to zkouší dál. Když server neběží delší dobu, klient může na Odeslat kliknout později a odesílání naváže, kde skončilo, nebo si ji uložit do počítače.

## Nastavení

Povinné je jen heslo. Na webhostingu je nastavení v souboru `csr-config.php`, v Dockeru v proměnných prostředí.

| `csr-config.php` | Docker | Výchozí | Význam |
|---|---|---|---|
| `password_hash` | `CSR_PASSWORD` | není | Vaše heslo. V souboru je jen jeho otisk, který vytvoří stránka s nastavením. Docker bere přímo heslo, nebo otisk v `CSR_PASSWORD_HASH`. |
| `title` | `CSR_TITLE` | Client Screen Recorder | Název v záhlaví. |
| `accent` | `CSR_ACCENT` | `#ffb81c` | Vaše barva. Barva textu na ní se přizpůsobí sama. |
| `logo` | `CSR_LOGO` | značka nahrávače | Místní soubor SVG, PNG, JPG nebo WebP do 512 kB, třeba `logo.svg` vedle `recorder.php`, v Dockeru `/data/logo.svg`. |
| `lang` | `CSR_LANG` | `auto` | `auto` se řídí prohlížečem návštěvníka. `en` nebo `cs` nastaví jazyk všem, kdo si ho sami nepřepnuli. |
| `data_dir` | nastaveno na `/data` | `csr-data` vedle souboru | Kam se nahrávky ukládají. |
| `max_file_mb` | `CSR_MAX_FILE_MB` | 1500 | Největší nahrávka. V běžné kvalitě je 1500 MB přes hodinu. |
| `max_link_mb` | `CSR_MAX_LINK_MB` | 20000 | Místo pro všechny nahrávky jednoho odkazu. Jeden odkaz navíc přijme nejvýš 500 nahrávek. |
| `email` | nejde | není | Kam oznámit novou nahrávku. Používá `mail()` v PHP, server tedy musí umět posílat poštu. |

Na stránkách pro klienty není žádná reklama na tento projekt. S vaším názvem, logem a barvou budou vaše.

### Automatické vystředění obličeje

Kolečko s kamerou umí najít obličej klienta a držet ho uprostřed. V Dockeru to funguje rovnou. Na webhostingu je to volitelný doplněk, protože knihovna na hledání obličeje je mnohem větší než celý nahrávač: stáhněte [`csr-face.zip`](https://github.com/kojott/client-screen-recorder/releases/latest/download/csr-face.zip), rozbalte ho a složku `csr-face` nahrajte vedle `recorder.php`. Bez ní kolečko ukazuje střed obrazu a klient si ho může posunout.

Hledání běží v prohlížeči klienta. Nikam se nic neposílá.

## Ostrý provoz na serveru

### Docker s automatickým https

[`docs/docker-compose.yml`](docs/docker-compose.yml) spustí nahrávač za serverem [Caddy](https://caddyserver.com), který si sám zařídí certifikát. Nasměrujte na server doménu, změňte v souboru doménu a heslo a spusťte:

```sh
docker compose up -d
```

### Za vlastní proxy, ve složce existujícího webu

Nic se nenastavuje, nahrávač svou adresu pozná sám. Pokud proxy běží na stejném serveru, zveřejněte port jako `-p 127.0.0.1:8080:8080`, aby ji nikdo neobešel.

nginx ([`docs/nginx-proxy.conf`](docs/nginx-proxy.conf)):

```nginx
location /record/ {
    proxy_pass http://127.0.0.1:8080/;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 2m;
    access_log off;    # v adresách jsou tajné kódy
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

### Vlastní složka místo svazku Dockeru

Složku nejdřív vytvořte a kontejner spusťte pod jejím vlastníkem. Jako root místo toho spusťte `chown 1000:1000 recordings` a `--user` vynechte.

```sh
mkdir recordings
docker run -d --name recorder -p 8080:8080 --user "$(id -u):$(id -g)" \
  -v "$PWD/recordings:/data" -e CSR_PASSWORD='CHANGE-ME' ghcr.io/kojott/client-screen-recorder
```

### Záloha, aktualizace, mazání

- **Záloha svazku Dockeru:**
  ```sh
  docker run --rm -v recorder-data:/data:ro -v "$PWD":/backup alpine tar czf /backup/recordings.tar.gz -C /data .
  ```
  S Docker Compose:
  ```sh
  docker compose exec -T recorder tar czf - -C /data . > recordings.tar.gz
  ```
  Na webhostingu si stáhněte složku `csr-data`.
- **Obnovení ze zálohy:** zálohu rozbalte do prázdného svazku nebo složky dřív, než tam nahrávač poprvé spustíte. Pokud už běžel, smažte nejdřív novou složku s dlouhým náhodným názvem. Se dvěma takovými složkami se nahrávač zastaví a řekne to.
- **Aktualizace:** nahraďte `recorder.php` novým souborem, nebo stáhněte nový obraz, spusťte `docker rm -f recorder` a zopakujte svůj příkaz `docker run` (Compose: `docker compose pull && docker compose up -d`). Nastavení, odkazy i nahrávky zůstanou.
- **Smazání nahrávky:** tlačítko na to zatím není. Pod nahrávkou otevřete Podrobnosti, kde je název souboru, a smažte tento soubor i stejně pojmenovaný soubor `.json`. Cesta začíná ve složce s dlouhým náhodným názvem, v Dockeru to udělá `docker exec recorder sh -c 'rm /data/*/r/SLOŽKA/NÁZEV.*'`. Odkaz na video hned přestane fungovat. Smazání odkazu pro klienta v seznamu zastaví jen nové nahrávky.
- **Zapomenuté heslo:** přejmenujte `csr-config.php` na `csr-config-old.php`, na stránce nahrávače vytvořte nový, jeho řádek `password_hash` zkopírujte do původního souboru a tomu vraťte jeho název. Koncovku `.php` zachovejte: soubor s koncovkou `.bak` nebo `.txt` by server ukázal komukoli. V Dockeru spusťte `docker rm -f recorder` a zopakujte `docker run` s jiným `CSR_PASSWORD`.

## Bezpečnost a soukromí

- **První spuštění.** Bez hesla nahrávač nic nedělá a nic neukládá. Žádné výchozí heslo neexistuje.
- **Odkazy.** Odkazy pro klienty i na videa obsahují 128 náhodných bitů. Kdo odkaz má, může ho použít, nic dalšího se neověřuje. Zacházejte s nimi stejně opatrně jako s videi.
- **Soubory na disku.** Všechno je ve složce s náhodným názvem, který zná jen PHP. Nahrávky to chrání i na nginxu, který `.htaccess` nečte, a i když server vypisuje obsah složek. Pokud to hosting dovolí, nastavte přesto `data_dir` na složku mimo web: pak je neodhalí žádná chyba v nastavení serveru.
- **Přihlášení.** Špatná hesla se zpomalují na jeden pokus za dvě sekundy pro všechny dohromady. Účet se nezamyká, takže vás nikdo nemůže odříznout. Když někdo heslo zrovna hádá, možná se přihlásíte až na několikátý pokus a při trvalém náporu se nové přihlášení nemusí podařit, dokud neskončí. Kdo už přihlášený je, zůstane přihlášený, a klienti mohou dál nahrávat a odesílat. Odhlášení platí na všech vašich zařízeních.
- **Co přijme.** Jen obsah WebM a MP4 do nastavených limitů. Na disku vždy nechá volné 2 GB (na malém disku 5 %). Některé hostingy hlásí volné místo celého serveru, tam vaši kvótu chrání jen `max_link_mb`.
- **Cizí servery.** Stránky odjinud nic nenačítají: žádná písma, statistiky ani CDN. Hlídá to přísná Content Security Policy.
- **Co se ukládá.** Video, poznámka klienta, čas a to, co o sobě řekne prohlížeč: jeho název, verze a operační systém. IP adresa ne. Záznam vašeho webového serveru může obsahovat adresy s kódy i IP adresy, obraz Dockeru do svého záznamu nepíše ani jedno.
- **Šifrování.** Nahrávky na disku šifrované nejsou.

Na nahrávkách mohou být osobní údaje. Informovat o tom klienty a mazat staré nahrávky je na vás.

Našli jste bezpečnostní chybu? Použijte prosím na GitHubu *Security > Report a vulnerability*, ne veřejné hlášení.

## Co neumí

- **Nahrává se na počítači v Chromu.** Edge má stejné jádro, ale vyzkoušený není. Ve Firefoxu a Safari nahrávač klienta pustí dál s upozorněním: kamera tam není a nahrávání není vyzkoušené.
- **Telefony a tablety jen přehrávají.** Obrazovku nahrát neumějí, stránka proto nabídne zkopírování odkazu pro počítač.
- **Starší iPhony videa možná nepřehrají.** Obvykle jsou ve formátu WebM. Stránka pak nabídne stažení. Přehrávání na iPhonu vyzkoušené není.
- **Nahrává mikrofon, ne zvuk počítače.**
- Neumí stříhat, přepisovat řeč na text ani komentovat a má jen jeden účet správce.

## Srovnání

Ověřeno 22. prosince 2026 na odkazovaných stránkách. Nabídky se mění, před rozhodnutím se podívejte sami.

| | Co potřebuje klient | Zdarma | Kde video skončí |
|---|---|---|---|
| **Client Screen Recorder** | odkaz | všechno, omezuje vás jen disk | na vašem serveru |
| [Zight](https://zight.com/pricing) | odkaz, bez účtu a instalace | 5 žádostí měsíčně, každá 5 minut | u nich |
| [NeetoRecord](https://help.neetorecord.com/articles/request-a-recording) | odkaz na jedno použití, bez účtu | [200 videí měsíčně po 15 minutách](https://www.neetorecord.com/neetorecord/pricing) | u nich |
| [Screendesk](https://docs.screendesk.io/request-screen-recording/request-a-recording) | odkaz, bez instalace a účtu | [10 nahrávek měsíčně, uložené 30 dní](https://screendesk.io/pricing) | u nich |
| [Jam](https://jam.dev/pricing) | odkaz, bez instalace | 5 odkazů na nahrávání, každá nahrávka 5 minut | u nich |

Dobré nahrávače s otevřeným kódem jako [Cap](https://github.com/CapSoftware/Cap), [Screenity](https://github.com/alyssaxuu/screenity) a [SendRec](https://github.com/sendrec/sendrec) jsou určené k tomu, abyste nahrávali vy sami, a v tom umějí mnohem víc. Odkaz, přes který by nahrával někdo jiný pro vás, jejich popisy nezmiňují.

**Hostovanou službu zvolte**, když nechcete nic provozovat nebo potřebujete střih, přepis nebo práci v týmu. **Tento nahrávač zvolte**, když chcete mít videa na vlastním serveru a klientovi má stačit odkaz.

## Když něco nefunguje

| Co vidíte | Co s tím |
|---|---|
| „needs PHP 8.1 or newer“ | V administraci hostingu změňte verzi PHP. |
| „Nahrávky nejde ukládat“ | Webový server nesmí zapisovat do složky s `recorder.php`. Povolte to, nebo v ní vytvořte složku `csr-data` a povolte zápis jen do ní. Po obnovení ze zálohy viz [Obnovení](#záloha-aktualizace-mazání). V Dockeru viz [vlastní složka](#vlastní-složka-místo-svazku-dockeru). |
| „Tento web nedovoluje nahrávat mikrofon nebo obrazovku“ | Webový server posílá hlavičku `Permissions-Policy`, která to zakazuje. Povolte pro tuto adresu `microphone`, `camera` a `display-capture`. |
| Na Macu nahrávání nezačne | Povolte prohlížeči nahrávání obrazovky v Nastavení systému > Soukromí a zabezpečení. |
| Nové nastavení se neprojevilo | PHP si starý soubor může pár sekund pamatovat. Chvíli počkejte a stránku obnovte. |

## Vývoj

Čisté PHP a JavaScript, bez frameworku a bez závislostí. Spuštění ze zdrojového kódu:

```sh
CSR_PASSWORD='my-own-long-password' php -S localhost:8080 src/index.php
```

Jeden soubor i obraz vznikají ze stejného zdroje:

```sh
php tools/build.php                                               # dist/recorder.php
docker build -f docker/Dockerfile -t client-screen-recorder .     # obraz, uvnitř je tentýž soubor
```

Testy nahrávají v opravdovém Chromu proti jednorázovým kontejnerům: jeden soubor na Apachi a na nginxu a obraz Dockeru. Potřebují Docker, Chrome, PHP, Node a ffmpeg.

```sh
cd tests
npm ci
npm test                       # všechno
npm test -- flow guessing      # jen některé scénáře
```

`node tools/demo/make.mjs` vyrobí video a obrázky na této stránce z běžícího nahrávače.

**Další jazyk:** zkopírujte `src/lang/en.json` třeba jako `src/lang/de.json`, přeložte texty a sestavte nový soubor. Přepínač, výběr podle prohlížeče i formát data budou fungovat samy.

## Licence

[MIT](LICENSE). Hledání obličeje v obrazu Dockeru a v `csr-face.zip` je MediaPipe od Googlu pod licencí Apache 2.0, písmo Familjen Grotesk je pod SIL Open Font License. Podrobnosti jsou v [THIRD_PARTY.md](THIRD_PARTY.md).
