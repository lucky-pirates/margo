// Interface translations. Source strings in the code are English; SK maps them to Slovak.
// t('Text {x}', { x }) fills {placeholders}. applyI18n() translates static HTML
// (text nodes and title / placeholder / aria-label attributes) and can switch back.

const SK = {
  // ---- saving answers
  'The folder was not found.': 'Priečinok sa nenašiel.',
  'Save the answer': 'Uložiť odpoveď',
  'Save the answer as:': 'Uložiť odpoveď ako:',
  'To the folder {name}': 'Do priečinka {name}',
  'To the downloads': 'Do stiahnutých súborov',
  'Opens a preview for printing': 'Otvorí náhľad na tlač',
  'Already read aloud, saving costs nothing': 'Už prečítané, uloženie nič nestojí',
  'Paid: the audio is created by {model}': 'Platené: zvuk vytvorí {model}',
  'The audio is no longer stored.': 'Zvuk už nie je uložený.',
  'Keep the audio': 'Uchovať zvuk',
  'Permanently, with the conversation': 'Natrvalo, pri konverzácii',
  'Short-term, until the browser is closed': 'Krátkodobo, do zatvorenia prehliadača',
  'Kept audio can be played again or saved as MP3 without paying again. Permanent audio stays until you delete the conversation. When a history folder is set, it is saved there too, encrypted if the folder is encrypted. A change applies to new audio; what is already kept permanently stays.':
    'Uchovaný zvuk si môžeš znova prehrať alebo uložiť ako MP3 bez ďalšieho platenia. Trvalý zvuk zostane, kým nezmažeš konverzáciu. Ak máš nastavený priečinok s históriou, uloží sa aj tam, a ak je priečinok šifrovaný, uloží sa zašifrovaný. Zmena platí pre nový zvuk; čo je už uchované natrvalo, zostane.',
  'Permanently kept on this computer: {size} MB': 'Natrvalo uchované na tomto počítači: {size} MB',
  'Preparing the audio…': 'Pripravujem zvuk…',
  'This voice did not send the audio as MP3.': 'Tento hlas neposlal zvuk vo formáte MP3.',
  'reading {cost}': 'čítanie {cost}',
  'reading aloud': 'čítanie nahlas',
  'reading aloud {cost}': 'čítanie nahlas {cost}',
  'Read aloud by {model}: {cost}': 'Prečítal {model}: {cost}',
  '≈ is an estimate from the price list; the provider does not report the exact price.': '≈ je odhad podľa cenníka, poskytovateľ presnú cenu nehlási.',
  'Folder for Markdown files…': 'Priečinok pre súbory Markdown…',
  'Folder for Markdown files': 'Priečinok pre súbory Markdown',
  'Saved to {folder}: {name}': 'Uložené do {folder}: {name}',
  'Saved to the downloads: {name}': 'Uložené do stiahnutých súborov: {name}',
  'Could not save to the folder {folder}: {error}': 'Do priečinka {folder} sa nepodarilo uložiť: {error}',
  'Margo has no access to the folder.': 'Margo nemá prístup k priečinku.',
  'Open as PDF': 'Otvoriť ako PDF',
  'Saved answers': 'Uložené odpovede',
  'No folder is set: Markdown files go to the downloads.': 'Priečinok nie je nastavený: súbory Markdown idú do stiahnutých súborov.',
  'The save button under an answer writes a Markdown file here, for example into an Obsidian vault. After the browser restarts, it may ask once whether Margo can use the folder. The files are not encrypted.': 'Tlačidlo na uloženie pod odpoveďou sem zapíše súbor Markdown, napríklad do trezora Obsidianu. Po reštarte sa prehliadač môže raz opýtať, či Margo smie priečinok použiť. Súbory nie sú šifrované.',
  Page: 'Stránka',
  Question: 'Otázka',
  Date: 'Dátum',
  Price: 'Cena',
  Sources: 'Zdroje',
  Contents: 'Obsah',
  'Title page': 'Titulná strana',
  'Source, model and price': 'Zdroj, model a cena',
  'Save as PDF': 'Uložiť ako PDF',
  'In the print window choose “Save as PDF” as the printer.': 'V okne tlače vyber ako tlačiareň „Uložiť ako PDF“.',
  'This answer is no longer in the chat history.': 'Táto odpoveď už nie je v histórii chatov.',
  // ---- side panel
  'New chat': 'Nový chat',
  free: 'zadarmo',
  error: 'chyba',
  'When dictation stops': 'Po skončení diktovania',
  'Unlock with Windows Hello / Touch ID': 'Odomykať cez Windows Hello / Touch ID',
  '✓ On for this computer': '✓ Zapnuté pre tento počítač',
  'Instead of the password you confirm with your fingerprint, face or the PIN or password of your computer. It works only on this computer; on another computer turn it on there too. The password keeps working, and changing it turns this off.': 'Namiesto hesla potvrdíš odtlačkom prsta, tvárou alebo PIN kódom či heslom počítača. Funguje len na tomto počítači, na inom ho zapni tam. Heslo naďalej funguje a jeho zmena toto vypne.',
  'Windows Hello / Touch ID': 'Windows Hello / Touch ID',
  'This computer cannot unlock with Windows Hello / Touch ID.': 'Tento počítač nevie odomykať cez Windows Hello / Touch ID.',
  'Unlocking failed. Use the password.': 'Odomknutie zlyhalo. Použi heslo.',
  'Set a password first.': 'Najprv nastav heslo.',
  'Cancelled.': 'Zrušené.',
  'Lock the API keys': 'Zamknúť API kľúče',
  'API keys are unlocked. Click to lock them; Margo will ask for the password again.':
    'API kľúče sú odomknuté. Kliknutím ich zamkneš, Margo si potom znova vypýta heslo.',
  'many languages': 'mnoho jazykov',
  'no API key': 'chýba API kľúč',
  'Loading…': 'Načítavam…',
  'Default ({model})': 'Predvolený ({model})',
  'Besides the browser, only AI providers that have an API key (or an address, for the custom API) are offered, with their speech models.': 'Okrem prehliadača sa ponúkajú len poskytovatelia AI, ktorí majú zadaný API kľúč (pri vlastnom API adresu), a ich rečové modely.',
  'Stop after silence, seconds (0 = never)': 'Ukončiť po tichu, sekundy (0 = nikdy)',
  'Keep the text in the field (send it yourself)': 'Nechať text v poli (odošleš ho sám)',
  'Send it right away': 'Hneď ho odoslať',
  'The browser returned no text. Its speech service may be down; you can switch dictation to OpenAI in Settings → Voice.':
    'Prehliadač nevrátil žiadny text. Jeho rečová služba asi nefunguje; diktovanie môžeš prepnúť na OpenAI v Nastaveniach → Hlas.',
  'Read answers aloud': 'Čítať odpovede nahlas',
  'Read answers aloud: ON\nEach new answer is read aloud when it is written.': 'Čítanie odpovedí nahlas: ZAPNUTÉ\nKaždá nová odpoveď sa po napísaní prečíta nahlas.',
  'Read answers aloud: off': 'Čítanie odpovedí nahlas: vypnuté',
  'Dictation failed: the browser’s speech service is not reachable right now. You can switch dictation to OpenAI in Settings → Voice.':
    'Diktovanie zlyhalo: rečová služba prehliadača teraz nie je dostupná. Diktovanie môžeš prepnúť na OpenAI v Nastaveniach → Hlas.',
  'Dictation failed: the browser cannot recognise speech in {lang}.': 'Diktovanie zlyhalo: prehliadač nevie rozpoznávať reč v jazyku {lang}.',
  'Dictation failed: no microphone was found.': 'Diktovanie zlyhalo: nenašiel sa mikrofón.',
  'Margo is an open-source project': 'Margo je open-source projekt',
  'source code on GitHub': 'zdrojový kód na GitHube',
  '). It does not spy on anyone: no analytics and no servers of its own. Your questions go only to the AI provider you choose.':
    '). Nikoho nešpehuje: žiadna analytika ani vlastné servery. Tvoje otázky idú len k poskytovateľovi AI, ktorého si vyberieš.',
  'If privacy matters to you, take a look at': 'Ak ti ide o súkromie, pozri sa na',
  'Routstr is a marketplace of independent AI nodes. You pay per request in bitcoin (Lightning or Cashu), with no account. The API key is a Cashu token or an sk- key from the node. The address can be any node from the list on routstr.com/providers.':
    'Routstr je trh nezávislých AI uzlov. Platíš za každú požiadavku v bitcoinoch (Lightning alebo Cashu), bez účtu. API kľúč je Cashu token alebo sk- kľúč od uzla. Adresa môže byť ktorýkoľvek uzol zo zoznamu na routstr.com/providers.',
  '{n} models': '{n} modelov',
  '{n}k context': '{n}k kontext',
  'All your models have already answered. Add more in the settings.':
    'Všetky tvoje modely už odpovedali. Ďalšie pridáš v nastaveniach.',
  'No models.': 'Žiadne modely.',
  'Reads the video subtitles (turns them on for a moment and off again) and summarizes the content':
    'Prečíta titulky videa (na chvíľu ich zapne a zase vypne) a zhrnie obsah',
  'Summarize video': 'Zhrnúť video',
  'Page context: ON\nThe answer will use the content of the active tab:\n{page}':
    'Kontext stránky: ZAPNUTÝ\nOdpoveď použije obsah aktívnej karty:\n{page}',
  'Page context: OFF\nClick so the answer uses the content of the open page.':
    'Kontext stránky: VYPNUTÝ\nKlikni, aby odpoveď použila obsah otvorenej stránky.',
  'Think: ON': 'Premýšľaj: ZAPNUTÉ',
  'Think: off': 'Premýšľaj: vypnuté',
  '(with {name} the model decides itself)': '(pri {name} rozhoduje samotný model)',
  'Wrong password': 'Nesprávne heslo',
  Remove: 'Odstrániť',
  'This browser does not support dictation.': 'Diktovanie tento prehliadač nepodporuje.',
  'The microphone needs to be allowed. Opening the permission page…':
    'Treba povoliť mikrofón. Otváram stránku na povolenie…',
  'Dictation failed: {error}': 'Diktovanie zlyhalo: {error}',
  Hi: 'Ahoj',
  'Ask anything, add an image or a file, or use the buttons below to work with the open page.':
    'Opýtaj sa čokoľvek, vlož obrázok alebo súbor, alebo použi tlačidlá dole na prácu s otvorenou stránkou.',
  Copy: 'Kopírovať',
  'Copy code': 'Kopírovať kód',
  'Download as a file': 'Stiahnuť ako súbor',
  code: 'kód',
  'code sample': 'ukážka kódu',
  'Read aloud': 'Čítať nahlas',
  'No voice for reading aloud is available. Add a voice in the system settings (Windows: Settings → Time & language → Speech).':
    'Na čítanie nahlas nie je k dispozícii žiadny hlas. Pridaj hlas v nastaveniach systému (Windows: Nastavenia → Čas a jazyk → Reč).',
  'There is no voice for {lang}. Choose another voice in settings or add one in the system settings.':
    'Pre jazyk {lang} nie je k dispozícii hlas. Vyber iný hlas v nastaveniach alebo ho pridaj v nastaveniach systému.',
  'Stop reading': 'Zastaviť čítanie',
  'Thinking…': 'Premýšľam…',
  Reasoning: 'Premýšľanie',
  'Reasoning ({n} s)': 'Premýšľanie ({n} s)',
  'The model has not sent any thinking text yet.': 'Model zatiaľ neposlal žiadny text premýšľania.',
  'Sources ({n})': 'Zdroje ({n})',
  '{input} + {output} tokens': '{input} + {output} tokenov',
  '■ Stop': '■ Zastaviť',
  Regenerate: 'Vygenerovať znova',
  'Compare with another model': 'Porovnať s iným modelom',
  Compare: 'Porovnať',
  'Stopped.': 'Zastavené.',
  'Keys saved ✓ Suggested models were added to Models; change them as you like.':
    'Kľúče uložené ✓ Do sekcie Modely pribudli odporúčané modely, môžeš si ich upraviť.',
  'You are continuing from the answer of {model}. Which model should answer?':
    'Pokračuješ od odpovede modelu {model}. Ktorý model má odpovedať?',
  'Switch to {model}': 'Prepnúť na {model}',
  'Keep {model}': 'Ponechať {model}',
  'The answer is incomplete: the model reached its length limit.': 'Odpoveď je neúplná: model dosiahol svoj limit dĺžky.',
  'The answer is incomplete: the connection to the provider ended before the model finished.':
    'Odpoveď je neúplná: spojenie s poskytovateľom sa skončilo skôr, ako model dopísal.',
  'The answer is incomplete: the provider reported an error while answering.': 'Odpoveď je neúplná: poskytovateľ počas odpovede nahlásil chybu.',
  "The answer is incomplete: the provider's content filter stopped it.": 'Odpoveď je neúplná: zastavil ju filter obsahu poskytovateľa.',
  '⚠ The page or file contains text that tries to give instructions to AI. Margo passes it to the model as data only, but check the answer carefully.':
    '⚠ Stránka alebo súbor obsahuje text, ktorý sa snaží dávať pokyny AI. Margo ho modelu odovzdá len ako údaje, ale odpoveď si radšej skontroluj.',
  'Look at the attached files.': 'Pozri sa na priložené súbory.',
  'Could not read the page content: {error}': 'Obsah stránky som nemohol načítať: {error}',
  'PDF files cannot be sent to {names}; they are skipped there.':
    'PDF súbory {names} nevie prijať, tam ich vynechám.',
  Stop: 'Zastaviť',
  'Send (Enter)': 'Odoslať (Enter)',
  'Stop dictation': 'Zastaviť diktovanie',
  'Dictate by voice': 'Diktovať hlasom',
  'Nothing found.': 'Nič sa nenašlo.',
  'History is empty.': 'História je prázdna.',
  Delete: 'Vymazať',
  '🔒 API keys are locked.': '🔒 API kľúče sú zamknuté.',
  'API keys are locked': 'API kľúče sú zamknuté',
  'Unlock with Windows Hello / Touch ID': 'Odomknúť cez Windows Hello / Touch ID',
  'or with your password': 'alebo heslom',
  Password: 'Heslo',
  Unlock: 'Odomknúť',
  'Choose model': 'Vybrať model',
  'Attach an image or a file': 'Priložiť obrázok alebo súbor',
  'This page': 'Táto stránka',
  'This video': 'Toto video',
  'Tabs: {n}': 'Karty: {n}',
  'Ask about several tabs': 'Opýtať sa na viac kariet naraz',
  'The answer will use the tabs you picked, not the open page:\n{tabs}\nClick to change them.':
    'Odpoveď použije vybrané karty, nie otvorenú stránku:\n{tabs}\nKliknutím ich zmeníš.',
  'Tabs for the next question:': 'Karty k ďalšej otázke:',
  'Tabs in other windows:': 'Karty v iných oknách:',
  'There are no tabs that can be read.': 'Nie sú otvorené žiadne karty, ktoré sa dajú prečítať.',
  Done: 'Hotovo',
  'Ask about the picked tabs…': 'Opýtaj sa na vybrané karty…',
  'Reading the tabs…': 'Čítam karty…',
  'None of the picked tabs could be read.': 'Žiadnu z vybraných kariet sa nepodarilo prečítať.',
  'Could not read the tab “{title}”: {error}.': 'Kartu „{title}“ sa nepodarilo prečítať: {error}.',
  'there is no text on it': 'nie je na nej žiadny text',
  'it is asleep or still loading, open it and try again': 'je uspatá alebo sa ešte načítava, otvor ju a skús to znova',
  'The tabs are long together, so I used only the beginning of the longer ones.':
    'Karty sú spolu dlhé, preto som z dlhších použil len začiatok.',
  Settings: 'Nastavenia',
  History: 'História',
  'Ask anything…': 'Opýtaj sa čokoľvek…',
  Think: 'Premýšľaj',
  'Drop the file here': 'Pusť súbor sem',
  'Search history…': 'Hľadať v histórii…',
  Close: 'Zavrieť',
  'Edit the model list…': 'Upraviť zoznam modelov…',
  'Compare with:': 'Porovnať s:',


  // ---- selection menu
  More: 'Viac',
  'The model selected in the panel': 'Model vybraný v paneli',
  'Edit buttons…': 'Upraviť tlačidlá…',
  'Wait for my question before sending': 'Pred odoslaním počkať na moju otázku',
  'Show in the menu': 'Zobraziť v menu',
  'Instruction for the AI, e.g. “Rewrite the selected text in simple words.”':
    'Inštrukcia pre AI, napr. „Prepíš označený text jednoduchými slovami.“',
  'Add the content of the whole page, not only the selected text': 'Pridať obsah celej stránky, nielen označený text',
  'Ask about the selected text…': 'Opýtaj sa na označený text…',
  'Open the Margo panel with its icon in the toolbar; the answer will be there.':
    'Otvor panel Margo ikonou na lište prehliadača, odpoveď bude v ňom.',
  'Selected text': 'Označený text',
  'Show a small menu under the cursor after selecting text on a web page':
    'Po označení textu na webovej stránke zobraziť pod kurzorom malé menu',
  'The answer appears in the panel, in the answer language. The selected text is sent to the AI only after you choose a button.':
    'Odpoveď sa zobrazí v paneli, v jazyku odpovedí. Označený text sa pošle AI až po výbere tlačidla.',
  'Click a button to edit it. The first four are right in the menu, the others under “More”; the arrows change the order.':
    'Tlačidlo upravíš kliknutím. Prvé štyri sú priamo v menu, ostatné pod „Viac“, poradie zmeníš šípkami.',

  // ---- keyboard shortcuts
  'Keyboard shortcuts': 'Klávesové skratky',
  'Open the panel': 'Otvoriť panel',
  'A shortcut opens the panel and runs the button right away. The browser keeps the keys, so you change them on its own page.':
    'Skratka otvorí panel a hneď spustí tlačidlo. Klávesy má na starosti prehliadač, preto ich zmeníš na jeho vlastnej stránke.',
  'Change the keys': 'Zmeniť klávesy',
  'Button for shortcut {n}': 'Tlačidlo pre skratku {n}',
  'Button {n} in the panel ({name})': '{n}. tlačidlo v paneli ({name})',
  'Button {n} in the panel (none now)': '{n}. tlačidlo v paneli (teraz žiadne)',
  'not set': 'nenastavené',
  'Wait until the answer is finished.': 'Počkaj, kým sa odpoveď dokončí.',
  'This shortcut summarizes a video. Open one on YouTube first.': 'Táto skratka zhrnie video. Najprv nejaké otvor na YouTube.',
  'This shortcut has no button. Choose one in the settings.': 'Táto skratka nemá tlačidlo. Vyber ho v nastaveniach.',

  // ---- library messages
  'Unknown provider: {provider}': 'Neznámy poskytovateľ: {provider}',
  'Custom API': 'Vlastné API',
  'Enter the address of your custom API in the settings.': 'Zadaj v nastaveniach adresu svojho vlastného API.',
  'price depends on the chosen model': 'cena podľa zvoleného modelu',
  'price unknown': 'cena neznáma',
  '{input} / {output} per 1M': '{input} / {output} za 1M',
  ' (Ollama blocks requests from extensions. Set the environment variable OLLAMA_ORIGINS=chrome-extension://* and restart Ollama.)':
    ' (Ollama blokuje požiadavky z rozšírení. Nastav premennú prostredia OLLAMA_ORIGINS=chrome-extension://* a reštartuj Ollamu.)',
  'Missing API key for {name}. Enter it in the settings.': 'Chýba API kľúč pre {name}. Zadaj ho v nastaveniach.',
  'Auto (OpenRouter picks the model)': 'Auto (OpenRouter vyberie model)',
  'Could not find the active tab.': 'Nenašiel som aktívnu kartu.',
  'This page (an internal browser page) cannot be read.': 'Z tejto stránky (interná stránka prehliadača) sa nedá čítať.',
  'Jump to {time} in the video': 'Skočiť na {time} vo videu',
  'Could not jump in the video: {error}': 'Vo videu sa nepodarilo skočiť: {error}',
  'Could not load the video subtitles, using only the video description.':
    'Titulky k videu sa nepodarilo načítať, použijem len popis videa.',
  'The page is long, I used its beginning.': 'Stránka je dlhá, použil som jej začiatok.',
  'the image cannot be loaded': 'obrázok sa nedá načítať',
  'image.png': 'obrázok.png',
  file: 'súbor',
  'the PDF is larger than 20 MB': 'PDF je väčšie ako 20 MB',
  'this file type is not supported yet (supported: images, PDF, text files)':
    'tento typ súboru zatiaľ neviem spracovať (podporované: obrázky, PDF, textové súbory)',
  'The key vault is locked.': 'Trezor kľúčov je zamknutý.',
  'Unlock the keys first.': 'Najprv odomkni kľúče.',

  // ---- options
  'Margo – settings': 'Margo – nastavenia',
  'Saved ✓': 'Uložené ✓',
  General: 'Všeobecné',
  'More information': 'Viac informácií',
  'AI and models': 'AI a modely',
  'Getting started: set a password or continue without one, add an API key, then pick your models.':
    'Ako začať: nastav heslo alebo pokračuj bez neho, pridaj API kľúč a vyber modely.',
  'Turn on': 'Zapnúť',
  'Turn off': 'Vypnúť',
  'Models in the panel': 'Modely v paneli',
  'Add or remove models': 'Pridať alebo odobrať modely',
  'Click a button to edit it. The switch shows or hides it in the panel.':
    'Kliknutím tlačidlo upravíš. Prepínač ho v paneli zobrazí alebo skryje.',
  'only on YouTube': 'len na YouTube',
  'Reads the subtitles: turns them on for a moment and off again. The answer contains times; click one to jump there in the video.':
    'Prečíta titulky: na chvíľu ich zapne a zase vypne. V odpovedi sú časy, kliknutím na čas skočíš na dané miesto vo videu.',
  'Instruction for the AI': 'Inštrukcia pre AI',
  'Data and sync': 'Dáta a synchronizácia',
  'Sync through your browser account': 'Synchronizovať cez účet v prehliadači',
  'Extension sync must be turned on in the browser. The password itself is never synced.':
    'V prehliadači musí byť zapnutá synchronizácia rozšírení. Samotné heslo sa nesynchronizuje nikdy.',
  'Backup to a file': 'Záloha do súboru',
  Export: 'Exportovať',
  Import: 'Importovať',
  'Chat history': 'História chatov',
  'Encrypt the history in the folder': 'Šifrovať históriu v priečinku',
  'Uses the same password as your API keys. On another computer pick the same folder and enter the password once. Install Margo 1.1.0 or newer on all your computers: older versions cannot read the encrypted chats and keep saving theirs unencrypted. OneDrive or Dropbox may keep earlier unencrypted versions of the files in its recycle bin and version history. File names, sizes and times stay visible. The history kept in this browser is not encrypted.':
    'Používa to isté heslo ako API kľúče. Na inom počítači vyber ten istý priečinok a raz zadaj heslo. Na všetky počítače nainštaluj Margo 1.1.0 alebo novšie: staršie verzie zašifrované chaty neprečítajú a svoje ukladajú ďalej nezašifrované. OneDrive či Dropbox môže mať staršie nezašifrované verzie súborov v koši a v histórii verzií. Názvy, veľkosti a časy súborov ostávajú viditeľné. História uložená v tomto prehliadači šifrovaná nie je.',
  '🔒 The history in the folder is encrypted. Set a password in AI and models first, best the same one as on your other computer.':
    '🔒 História v priečinku je zašifrovaná. Najprv nastav heslo v časti AI a modely, najlepšie to isté ako na druhom počítači.',
  '🔒 The history in the folder is encrypted with another password. Enter the password of the computer where you turned the encryption on or last changed it.':
    '🔒 História v priečinku je zašifrovaná iným heslom. Zadaj heslo z počítača, na ktorom si zapol šifrovanie alebo naposledy menil heslo.',
  '🔒 The history in the folder is encrypted. It syncs only while the API keys are unlocked.':
    '🔒 História v priečinku je zašifrovaná. Synchronizuje sa, len keď sú API kľúče odomknuté.',
  '🔒 Chats in the folder are encrypted. If you forget the password, nobody can open the files.':
    '🔒 Chaty v priečinku sú zašifrované. Ak zabudneš heslo, súbory už nikto neotvorí.',
  'Chats in the folder are not encrypted, including the page content you shared with the AI. To encrypt them, set a password in AI and models first.':
    'Chaty v priečinku nie sú šifrované, vrátane obsahu stránok, ktorý si zdieľal s AI. Ak ich chceš šifrovať, najprv nastav heslo v časti AI a modely.',
  '⚠ Files in the folder that could not be read or converted: {n}. They were left as they are.':
    '⚠ Súbory v priečinku, ktoré sa nedali prečítať alebo previesť: {n}. Ostali tak, ako sú.',
  'Encrypting the history… Keep this page open.': 'Šifrujem históriu… Nechaj túto stránku otvorenú.',
  'Decrypting the history… Keep this page open.': 'Dešifrujem históriu… Nechaj túto stránku otvorenú.',
  'The history in the folder is encrypted ✓': 'História v priečinku je zašifrovaná ✓',
  'The history in the folder is no longer encrypted.': 'História v priečinku už nie je šifrovaná.',
  'Encrypt all chats in the folder with the password of your API keys?\n\nIf you forget the password, nobody can open the files. Only the history kept in the browser stays.':
    'Zašifrovať všetky chaty v priečinku heslom k API kľúčom?\n\nAk heslo zabudneš, súbory už nikto neotvorí. Ostane len história uložená v prehliadači.',
  'Decrypt all chats in the folder? Anyone with access to the folder will be able to read them.':
    'Dešifrovať všetky chaty v priečinku? Prečíta si ich každý, kto má k priečinku prístup.',
  'Start again with the password of this computer?\n\nChats from this browser are encrypted again. Chats that are only in the folder stay unreadable, unless another computer that can still open them syncs again.':
    'Začať odznova s heslom tohto počítača?\n\nChaty z tohto prehliadača sa zašifrujú nanovo. Chaty, ktoré sú len v priečinku, ostanú nečitateľné, ak ich znova nezosynchronizuje iný počítač, ktorý ich ešte vie otvoriť.',
  'I forgot the password': 'Zabudol som heslo',
  'Export chats to a readable file': 'Export chatov do čitateľného súboru',
  'Export chats': 'Exportovať chaty',
  You: 'Ty',
  'Page: {title}': 'Stránka: {title}',
  'Attachments: {names}': 'Prílohy: {names}',
  'The file margo-key.json in the history folder cannot be read. Wait until the folder is synced and try again.':
    'Súbor margo-key.json v priečinku histórie sa nedá prečítať. Počkaj, kým sa priečinok zosynchronizuje, a skús to znova.',
  'The key could not be saved to the folder.': 'Kľúč sa nepodarilo uložiť do priečinka.',
  'Margo has no access to the history folder.': 'Margo nemá prístup k priečinku histórie.',
  'Unlock the history first.': 'Najprv odomkni históriu.',
  '🔒 Unlock to sync with the history folder': '🔒 Odomknúť a synchronizovať s priečinkom histórie',
  'Chats in the folder are not encrypted, including the page content you shared with the AI.':
    'Chaty v priečinku nie sú šifrované, vrátane obsahu stránok, ktorý si poslal AI.',
  'made by': 'vytvoril',
  'Getting started:': 'Ako začať:',
  'Interface language': 'Jazyk rozhrania',
  Answers: 'Odpovede',
  'Answer language': 'Jazyk odpovede',
  'Instruction for the model (system prompt)': 'Inštrukcia pre model (systémový prompt)',
  'E.g.: Answer briefly and to the point. I am a programmer, no need to explain technical terms.':
    'Napr.: Odpovedaj stručne a vecne. Som programátor, technické pojmy netreba vysvetľovať.',
  'Web search': 'Vyhľadávanie na internete',
  'Search mode': 'Režim vyhľadávania',
  '≈ {min}–{max} input tokens': '≈ {min}–{max} vstupných tokenov',
  "Model's own search, else the engine below": 'Vlastné vyhľadávanie modelu, inak vyhľadávač nižšie',
  'Always the engine below': 'Vždy vyhľadávač nižšie',
  'Search engine': 'Vyhľadávač',
  'Exa (about $0.007 per search)': 'Exa (cca 0,007 $ za vyhľadávanie)',
  'Parallel (about $0.005 per search)': 'Parallel (cca 0,005 $ za vyhľadávanie)',
  'Firecrawl (full page text, about $0.07 per search)': 'Firecrawl (plný text stránok, cca 0,07 $ za vyhľadávanie)',
  'Own search works with Anthropic, Venice.ai and through OpenRouter with OpenAI, Anthropic, xAI and Perplexity models. Exa, Parallel and Firecrawl run through OpenRouter, so they need an OpenRouter API key. Models that cannot search by themselves (e.g. directly from OpenAI, Ollama, Routstr or a custom API) search when you ask them to, e.g. “search the web for…”.':
    'Vlastné vyhľadávanie majú Anthropic, Venice.ai a cez OpenRouter modely OpenAI, Anthropic, xAI a Perplexity. Exa, Parallel a Firecrawl idú cez OpenRouter, takže potrebujú API kľúč OpenRouteru. Modely, ktoré samy vyhľadávať nevedia (napr. priamo od OpenAI, Ollama, Routstr alebo vlastné API), vyhľadajú, keď ich o to požiadaš, napr. „vyhľadaj na internete…“.',
  'Web search for this model needs an OpenRouter API key.': 'Vyhľadávanie pre tento model potrebuje API kľúč OpenRouteru.',
  'Searching the web…': 'Vyhľadávam na internete…',
  '{cost} (of which web search {search})': '{cost} (z toho vyhľadávanie {search})',
  'Web search failed: {error}': 'Vyhľadávanie zlyhalo: {error}',
  'Maximum page context length (characters)': 'Maximálna dĺžka kontextu stránky (znaky)',
  Models: 'Modely',
  'Tick the models you want to choose from in the panel and to compare answers with. Prices are per 1 million tokens (input / output).':
    'Zaškrtni modely, ktoré chceš mať v paneli na výber a na porovnanie odpovedí. Ceny sú za 1 milión tokenov (vstup / výstup).',
  'Search models…': 'Hľadať model…',
  'By name': 'Podľa názvu',
  'By price': 'Podľa ceny',
  'Refresh the list': 'Obnoviť zoznam',
  'Chat font size:': 'Veľkosť písma v chate:',
  'This is how answer text will look in the panel.': 'Takto bude vyzerať text odpovede v paneli.',
  'Reading aloud': 'Čítanie nahlas',
  Dictation: 'Diktovanie',
  'Dictate through': 'Diktovať cez',
  'Browser (built-in speech recognition, free)': 'Prehliadač (vstavané rozpoznávanie reči, zadarmo)',
  'OpenAI (paid, uses the OpenAI key from AI providers)': 'OpenAI (platené, použije kľúč OpenAI z poskytovateľov AI)',
  'Custom API (address and key from AI providers)': 'Vlastné API (adresa a kľúč z poskytovateľov AI)',
  'Transcription model': 'Model na prepis',
  'Read through': 'Čítať cez',
  'Browser (voices of the system and browser, free)': 'Prehliadač (hlasy systému a prehliadača, zadarmo)',
  'Azure Speech (Microsoft neural voices, has a free tier)': 'Azure Speech (neurónové hlasy Microsoftu, má bezplatnú úroveň)',
  'OpenAI (paid; OpenAI ends this service on 6 January 2027)': 'OpenAI (platené; OpenAI túto službu ukončí 6. januára 2027)',
  'Create a Speech resource in the Azure portal and copy its key and region (e.g. westeurope).':
    'V Azure portáli vytvor prostriedok Speech a skopíruj jeho kľúč a oblasť (napr. westeurope).',
  Region: 'Oblasť',
  'Azure Speech key': 'Kľúč Azure Speech',
  'Save key': 'Uložiť kľúč',
  Model: 'Model',
  'Transcribing…': 'Prepisujem…',
  'Enter the Azure Speech key and region in the settings.': 'Zadaj v nastaveniach kľúč a oblasť Azure Speech.',
  'The audio could not be played.': 'Zvuk sa nepodarilo prehrať.',
  Voice: 'Hlas',
  'all languages': 'všetky jazyky',
  'Reading speed:': 'Rýchlosť čítania:',
  '▶ Try it': '▶ Vyskúšať',
  'Buttons and prompts': 'Tlačidlá a prompty',
  'In the panel': 'V paneli',
  'Instruction for the video summary': 'Inštrukcia pre zhrnutie videa',
  '＋ Add button': '＋ Pridať tlačidlo',
  'Restore defaults': 'Obnoviť predvolené',
  'API key security': 'Zabezpečenie API kľúčov',
  'The keys will be encrypted with a password. If you forget the password, you will have to enter the keys again.':
    'Kľúče budú zašifrované heslom. Ak heslo zabudneš, kľúče bude treba zadať znova.',
  'New password': 'Nové heslo',
  'Repeat password': 'Zopakuj heslo',
  'Set password': 'Nastaviť heslo',
  'The keys are locked. Unlock them to enter an API key.': 'Kľúče sú zamknuté. Pred zadaním API kľúča ich odomkni.',
  'Before you enter an API key, set a password for the keys or continue without one.': 'Skôr než zadáš API kľúč, nastav pre kľúče heslo alebo pokračuj bez neho.',
  'Continue without a password': 'Pokračovať bez hesla',
  'Without a password the keys are protected less: they are encrypted, but the key to them is kept in the browser, so someone with access to your computer could get to them.':
    'Bez hesla sú kľúče chránené slabšie: sú síce zašifrované, ale kľúč k nim je uložený v prehliadači, takže by sa k nim mohol dostať niekto s prístupom k tvojmu počítaču.',
  'I forgot the password (deletes the keys)': 'Zabudol som heslo (vymaže kľúče)',
  'Lock now': 'Zamknúť teraz',
  'Change / set password': 'Zmeniť / nastaviť heslo',
  'Ask for the password after the browser starts': 'Pýtať heslo po spustení prehliadača',
  'When off, the keys stay unlocked after a restart, until you lock them with “Lock now”. Anyone using your computer account can then use them.':
    'Keď je vypnuté, kľúče ostanú odomknuté aj po reštarte, kým ich nezamkneš tlačidlom „Zamknúť teraz“. Vtedy ich môže použiť ktokoľvek s prístupom k tvojmu používateľskému účtu v počítači.',
  'AI providers': 'Poskytovatelia AI',
  'API keys are synced only when they are protected by a password.':
    'API kľúče sa synchronizujú iba vtedy, keď sú chránené heslom.',
  'Sync folder': 'Priečinok na synchronizáciu',
  'Choose a folder that is synced between your computers, e.g. in OneDrive or Dropbox. Margo saves every chat there as a file, with the audio of answers read by a paid voice, and loads chats from your other computers. Pick the same folder on each computer.':
    'Vyber priečinok, ktorý sa synchronizuje medzi tvojimi počítačmi, napr. v OneDrive alebo Dropboxe. Margo doň uloží každý chat ako súbor aj so zvukom odpovedí, ktoré prečítal platený hlas, a načíta chaty z tvojich ostatných počítačov. Na každom počítači vyber ten istý priečinok.',
  'Choose folder': 'Vybrať priečinok',
  'Choose another folder': 'Vybrať iný priečinok',
  'Sync now': 'Synchronizovať teraz',
  'Stop using the folder': 'Prestať používať priečinok',
  'Delete history': 'Vymazanie histórie',
  'No folder is set: the history stays on this computer.': 'Priečinok nie je nastavený: história ostáva na tomto počítači.',
  'Folder: {name}': 'Priečinok: {name}',
  'Folder: {name} (click “Sync now” to allow access again)': 'Priečinok: {name} (prístup znova povolíš tlačidlom „Synchronizovať teraz“)',
  'History synced with the folder.': 'História je zosynchronizovaná s priečinkom.',
  '↻ Sync with the history folder': '↻ Synchronizovať s priečinkom histórie',
  '🔁 Key sync: OFF. Sync between computers is turned off in Data and sync.':
    '🔁 Synchronizácia kľúčov: VYPNUTÁ. Synchronizácia medzi počítačmi je vypnutá v časti Dáta a synchronizácia.',
  '🔁 Key sync: ON. The keys are protected by a password, so their encrypted copy is synced to your other computers. Unlock them there with the same password.':
    '🔁 Synchronizácia kľúčov: ZAPNUTÁ. Kľúče sú chránené heslom, preto sa ich zašifrovaná kópia prenesie na tvoje ďalšie počítače. Tam ich odomkneš tým istým heslom.',
  '🔁 Key sync: OFF. Keys are synced only when they are protected by a password. Set a password to sync them.':
    '🔁 Synchronizácia kľúčov: VYPNUTÁ. Kľúče sa synchronizujú iba vtedy, keď sú chránené heslom. Nastav heslo, ak ich chceš synchronizovať.',
  'Clear the whole chat history': 'Vymazať celú históriu chatov',
  'Saves settings, buttons and the model list to a file. API keys and chat history are not included.':
    'Uloží nastavenia, tlačidlá a zoznam modelov do súboru. API kľúče ani história chatov v ňom nie sú.',
  'Settings imported ✓': 'Nastavenia naimportované ✓',
  'This file does not contain Margo settings.': 'Tento súbor neobsahuje nastavenia Margo.',
  'Automatic (language of the question)': 'Automaticky (podľa jazyka otázky)',
  'Remove from list': 'Odobrať',
  'Loading models…': 'Načítavam modely…',
  'To load {name} models, first save its API key and unlock the keys.':
    'Na načítanie modelov {name} najprv ulož jeho API kľúč a odomkni kľúče.',
  'Automatic (by answer language)': 'Automaticky (podľa jazyka odpovede)',
  'Hello, this is how my voice sounds when reading answers.': 'Ahoj, takto znie môj hlas pri čítaní odpovedí.',
  'Button name': 'Názov tlačidla',
  'Instruction for the AI, e.g. “Make a short summary of the page.”': 'Inštrukcia pre AI, napr. „Urob krátke zhrnutie webu.“',
  'Add the content of the open page (even when context is off in the panel)':
    'Pridať obsah otvorenej stránky (aj keď je kontext v paneli vypnutý)',
  'Show in panel': 'Zobraziť v paneli',
  'Move up': 'Posunúť vyššie',
  'Move down': 'Posunúť nižšie',
  'New button': 'Nové tlačidlo',
  'No keys are set yet. Set a password or continue without one.': 'Kľúče zatiaľ nie sú nastavené. Nastav heslo alebo pokračuj bez neho.',
  '⚠ Keys are stored without a password.': '⚠ Kľúče sú uložené bez hesla.',
  '🔒 Keys are locked with a password.': '🔒 Kľúče sú zamknuté heslom.',
  '🔓 Keys are protected by a password and unlocked now.': '🔓 Kľúče sú chránené heslom a teraz odomknuté.',
  'key saved': 'kľúč uložený',
  'Get an API key': 'Získať API kľúč',
  'local, no key': 'lokálne, bez kľúča',
  'Any OpenAI-compatible API, e.g. LM Studio, LiteLLM, Groq, Mistral or your own server. The address usually ends with /v1.':
    'Akékoľvek API kompatibilné s OpenAI, napr. LM Studio, LiteLLM, Groq, Mistral alebo tvoj vlastný server. Adresa zvyčajne končí na /v1.',
  'Name, e.g. My server': 'Názov, napr. Môj server',
  Name: 'Názov',
  'API address': 'Adresa API',
  'e.g. llama-3.3-70b, qwen3-32b': 'napr. llama-3.3-70b, qwen3-32b',
  'Models (optional, separated by commas, when the API does not list them)':
    'Modely (nepovinné, oddelené čiarkou, ak ich API samo nevypíše)',
  'API key (optional)': 'API kľúč (nepovinný)',
  'Ollama needs no key. To accept requests from the browser, set the system variable OLLAMA_ORIGINS=chrome-extension://* and restart Ollama.':
    'Ollama nepotrebuje kľúč. Aby prijala požiadavky z prehliadača, nastav v systéme premennú OLLAMA_ORIGINS=chrome-extension://* a reštartuj Ollamu.',
  '•••••••• (leave empty to keep it)': '•••••••• (ponechaj prázdne, ak nemeníš)',
  'API key': 'API kľúč',
  'Remove key': 'Odstrániť kľúč',
  'The password must have at least {n} characters.': 'Heslo musí mať aspoň {n} znakov.',
  'The passwords do not match.': 'Heslá sa nezhodujú.',
  'Delete all saved API keys and set a new password?': 'Vymazať všetky uložené API kľúče a nastaviť nové heslo?',
  'Keys saved ✓': 'Kľúče uložené ✓',
  'Nothing changed.': 'Nič sa nezmenilo.',
  'Really delete the whole chat history?': 'Naozaj vymazať celú históriu chatov?',
  'History deleted.': 'História vymazaná.',

  // ---- spending
  Spending: 'Výdavky',
  'Show spending': 'Zobraziť výdavky',
  Hide: 'Skryť',
  Today: 'Dnes',
  'This month': 'Tento mesiac',
  'Answers: {n}': 'Odpovede: {n}',
  'limit {limit}': 'limit {limit}',
  'Spent today: {day} · this month: {month}': 'Výdavky dnes: {day} · tento mesiac: {month}',
  'Daily limit reached. Spent today: {spent}, limit: {limit}.': 'Denný limit je dosiahnutý. Výdavky dnes: {spent}, limit: {limit}.',
  'Close to the daily limit. Spent today: {spent}, limit: {limit}.': 'Blíži sa denný limit. Výdavky dnes: {spent}, limit: {limit}.',
  'Monthly limit reached. Spent this month: {spent}, limit: {limit}.': 'Mesačný limit je dosiahnutý. Výdavky tento mesiac: {spent}, limit: {limit}.',
  'Close to the monthly limit. Spent this month: {spent}, limit: {limit}.': 'Blíži sa mesačný limit. Výdavky tento mesiac: {spent}, limit: {limit}.',
  'The sum of the prices shown under the answers on this computer, web search included. Reading aloud by a paid voice is included from version 1.2.0 on: OpenRouter reports its exact price, for OpenAI and Azure Margo estimates it from their price lists and marks it with ≈ (a free allowance at Azure is not taken into account). Dictation through an AI provider is not counted. Answers from before this overview existed are taken from the saved chats. The exact bill is in your account at the provider.':
    'Súčet cien, ktoré vidíš pri odpovediach na tomto počítači, vrátane vyhľadávania na webe. Čítanie nahlas plateným hlasom je zahrnuté od verzie 1.2.0: OpenRouter hlási jeho presnú cenu, pri OpenAI a Azure ju Margo odhadne z ich cenníka a označí znakom ≈ (voľný limit v Azure neberie do úvahy). Diktovanie cez poskytovateľa AI sa nepočíta. Odpovede spred vzniku tohto prehľadu sú doplnené z uložených chatov. Presné vyúčtovanie nájdeš v účte u poskytovateľa.',
  'Daily limit in $ (0 = none)': 'Denný limit v $ (0 = žiadny)',
  'Monthly limit in $ (0 = none)': 'Mesačný limit v $ (0 = žiadny)',
  'The panel warns you at 80% of a limit and again when you reach it. Margo keeps answering.':
    'Panel ťa upozorní pri 80 % limitu a znova, keď ho dosiahneš. Margo odpovedá ďalej.',
  'Answers without a known price this month: {n}. They are not in the total.':
    'Odpovede bez známej ceny tento mesiac: {n}. V súčte nie sú.',

  // ---- microphone permission page
  'Margo – microphone': 'Margo – mikrofón',
  'Allow the microphone for Margo': 'Povoliť mikrofón pre Margo',
  'The side panel cannot ask for microphone access by itself. Click the button and choose':
    'Bočný panel si nevie sám vypýtať prístup k mikrofónu. Klikni na tlačidlo a zvoľ',
  Allow: 'Povoliť',
  'in the browser prompt.': 'v okne prehliadača.',
  'Allow microphone': 'Povoliť mikrofón',
  '✓ The microphone is allowed. You can close this tab and click the microphone in the panel again.':
    '✓ Mikrofón je povolený. Túto kartu môžeš zavrieť a v paneli znova kliknúť na mikrofón.',
  'Access denied ({error}). You can allow it in the site settings (lock icon in the address bar).':
    'Prístup zamietnutý ({error}). Povoliť ho môžeš v nastaveniach stránky (ikona zámku v paneli adresy).',
};

let lang = 'en';

export function setLang(code) {
  lang = code === 'sk' ? 'sk' : 'en';
  if (globalThis.document) document.documentElement.lang = lang; // the service worker has no document
}

export function getLang() {
  return lang;
}

/** Locale for dates and language names. */
export function locale() {
  return lang === 'sk' ? 'sk-SK' : 'en-GB';
}

export function t(text, vars) {
  let out = lang === 'sk' ? (SK[text] ?? text) : text;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return out;
}

const originalText = new WeakMap();
const ATTRS = ['title', 'placeholder', 'aria-label', 'data-tip'];

/** Translates static text inside `root`. Elements marked data-no-i18n (and their children) are skipped. */
export function applyI18n(root = document.body) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (node) =>
      node.nodeType === Node.ELEMENT_NODE &&
      (node.hasAttribute('data-no-i18n') || node.tagName === 'SCRIPT' || node.tagName === 'STYLE')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  const visit = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!originalText.has(node)) {
        if (!node.nodeValue.trim()) return;
        originalText.set(node, node.nodeValue);
      }
      const orig = originalText.get(node);
      const m = orig.match(/^(\s*)([\s\S]*?)(\s*)$/);
      node.nodeValue = m[1] + t(m[2]) + m[3];
      return;
    }
    for (const a of ATTRS) {
      if (!node.hasAttribute(a)) continue;
      const key = `i18n${a.replace('-', '')}`;
      if (!(key in node.dataset)) node.dataset[key] = node.getAttribute(a);
      node.setAttribute(a, t(node.dataset[key]));
    }
  };
  visit(root);
  let n = walker.nextNode();
  while (n) {
    visit(n);
    n = walker.nextNode();
  }
  if (root === document.body && document.title) {
    if (!originalText.has(document)) originalText.set(document, document.title);
    document.title = t(originalText.get(document));
  }
}
