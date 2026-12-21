/* Shared IT/EN messages for the shell, catalog and title detail.
   Render translated text in dedicated nodes to preserve icons and controls. */
(function () {
  const translations = {
    it: {
      'domain.recovery.checking': 'Ricerca del dominio in corso…',
      'domain.recovery.found': 'Dominio trovato e verificato. Conferma per applicarlo:',
      'domain.recovery.not_found': 'Nessun dominio verificato trovato. Puoi riprovare dalle impostazioni.',
      'domain.recovery.error': 'Ricerca del dominio non riuscita. Puoi riprovare dalle impostazioni.',
      'common.cancel': 'Annulla', 'common.confirm': 'Conferma', 'common.close': 'Chiudi',
      'common.save': 'Salva', 'common.loading': 'Caricamento...', 'common.error': 'Errore',
      'common.retry': 'Riprova', 'common.refresh': 'Aggiorna',
      'raiplay.allGenres': 'Tutti i generi',
      'nav.search': 'Cerca', 'nav.downloads': 'Download', 'nav.requests': 'Richieste',
      'nav.myRequests': 'Le mie richieste', 'nav.files': 'File', 'nav.settings': 'Impostazioni',
      'help.title': 'Come si usa?', 'help.subtitle': 'Una guida rapida alle funzioni principali del portale.',
      'help.search.title': '1. Cerca un titolo', 'help.search.text': 'Scegli la sorgente, scrivi il titolo e premi Cerca. Apri la card per vedere stagioni, episodi e dettagli.',
      'help.download.title': '2. Scegli e scarica', 'help.download.text': 'Nella preview seleziona stagione ed episodi. Usa l’icona di download; il lavoro apparirà nella coda Download. Sulle card, Scarica compare solo per i film; Riproduci apre la pagina della sorgente nel browser; i titoli in arrivo mostrano solo la data.',
      'help.queue.title': '3. Controlla la coda', 'help.queue.text': 'Da Download puoi filtrare i lavori, vedere l’avanzamento, ritentare gli errori e aprire la cartella dei file completati.',
      'help.settings.title': '4. Configura il portale', 'help.settings.text': 'In Impostazioni puoi scegliere cartelle, profilo sorgente, conversione e notifiche. In Download, la sezione Motori mostra yt-dlp, aria2c e FFmpeg, con il pulsante per controllarli o aggiornarli.',
      'help.sources.title': '5. Sorgenti e ricerca', 'help.sources.text': 'Cambia sorgente sopra la ricerca. Se una sorgente non risponde, prova un’altra o attendi la fine della pausa automatica.',
      'help.seasons.title': '6. Serie, stagioni ed episodi', 'help.seasons.text': 'Per una serie seleziona la stagione dal menu vicino al titolo; gli episodi scorrono nella striscia e possono essere scaricati singolarmente.',
      'help.protection.title': '7. Profili e protezione della sorgente', 'help.protection.text': 'L’analisi hardware propone un profilo. Conservativo riduce il carico, Bilanciato è il punto di partenza, Libero rimuove il limite orario con il consenso dell’utente.',
      'help.library.title': '8. Libreria e nomi', 'help.library.text': 'Imposta le cartelle in Impostazioni → Librerie e definisci lo schema dei nomi. I file completati vengono organizzati automaticamente.',
      'help.notifications.title': '9. Notifiche e aggiornamenti', 'help.notifications.text': 'Attiva le notifiche generali per ricevere gli eventi della coda. Il pannello si aggiorna dal fondo della barra laterale, anche nella versione installata, di norma senza chiedere privilegi di amministratore.',
      'help.troubleshooting.title': '10. Se qualcosa non funziona', 'help.troubleshooting.text': 'Controlla la coda, consulta il log nelle Impostazioni ed esegui la diagnosi hardware. Il banner in alto segnala yt-dlp o aria2c da aggiornare e un FFmpeg senza encoder GPU funzionante: si risolve da Impostazioni > Download > Motori.',
      'help.note.title': 'Protezione della sorgente', 'help.note': 'Se una sorgente risponde lentamente o rifiuta richieste, non aumentare subito i download: riduci temporaneamente il profilo sorgente, attendi la fine dell’eventuale pausa automatica e poi riprova. Il profilo limita il numero di lavori, segmenti e richieste; non rimuove il blocco del provider.',
      'updates.check': 'Controlla aggiornamenti', 'home.next': 'Scopri cosa guardare',
      'home.media': 'serie, film, anime.', 'home.subtitle': 'Cerca nel catalogo, scegli audio e sottotitoli, e mandalo in libreria.',
      'search.placeholder': 'Film, serie TV...', 'search.button': 'Cerca',
      'requests.title': 'Coda richieste', 'requests.subtitle': 'Approvare risolve di nuovo il titolo e verifica le tracce prima di scaricare: una richiesta che non trova l’audio chiesto viene messa da parte, non sostituita.', 'requests.toReview': 'Da gestire', 'requests.inProgress': 'In corso', 'requests.all': 'Tutte',
      'downloads.title': 'Download', 'downloads.subtitle': 'Ogni download attraversa le sue fasi in ordine — video, una traccia per lingua audio, poi l’unione. La barra segue i segmenti ottenuti.',
      'downloads.refresh': 'Aggiorna', 'downloads.retryFailed': 'Riprova falliti', 'downloads.clearDone': 'Rimuovi completati', 'downloads.clearErrors': 'Pulisci errori',
      'downloads.cancelAll': 'Annulla tutto', 'downloads.all': 'Tutti', 'downloads.running': 'In corso', 'downloads.waiting': 'In attesa', 'downloads.scheduled': 'Programmati', 'downloads.completed': 'Completati', 'downloads.errors': 'Errori', 'downloads.empty': 'Nessun download in corso',
      'title.related': 'Correlati', 'title.switch': 'Scegli un altro titolo', 'title.item': 'Titolo',
      'nav.archive': 'Archivio', 'archive.title': 'Archivio', 'archive.subtitle': 'Tutto il catalogo StreamingCommunity, 60 titoli alla volta.',
      'archive.genre': 'Genere', 'archive.country': 'Paese', 'archive.anyGenre': 'Tutti i generi', 'archive.anyCountry': 'Tutti i paesi',
      'archive.filterUnsupported': 'Filtro non ancora supportato per l’archivio della sorgente',
      'archive.count': '{count} titoli', 'archive.count.one': '{count} titolo', 'archive.unavailable': 'Archivio non disponibile'
    },
    en: {
      'domain.recovery.checking': 'Searching for the source domain…',
      'domain.recovery.found': 'Domain found and verified. Confirm to apply it:',
      'domain.recovery.not_found': 'No verified domain found. You can retry from settings.',
      'domain.recovery.error': 'Domain discovery failed. You can retry from settings.',
      'common.cancel': 'Cancel', 'common.confirm': 'Confirm', 'common.close': 'Close',
      'common.save': 'Save', 'common.loading': 'Loading...', 'common.error': 'Error',
      'common.retry': 'Retry', 'common.refresh': 'Refresh',
      'raiplay.allGenres': 'All genres',
      'nav.search': 'Search', 'nav.downloads': 'Downloads', 'nav.requests': 'Requests',
      'nav.myRequests': 'My requests', 'nav.files': 'Files', 'nav.settings': 'Settings',
      'help.title': 'How to use', 'help.subtitle': 'A quick guide to the portal’s main features.',
      'help.search.title': '1. Search for a title', 'help.search.text': 'Choose a source, type a title and press Search. Open a card to see seasons, episodes and details.',
      'help.download.title': '2. Choose and download', 'help.download.text': 'In the preview select a season and episodes. Use the download icon; the job will appear in the Downloads queue. On the cards, Download appears only for films; Watch opens the source page in the browser; upcoming titles have no buttons.',
      'help.queue.title': '3. Monitor the queue', 'help.queue.text': 'From Downloads you can filter jobs, follow progress, retry errors and open the folder containing completed files.',
      'help.settings.title': '4. Configure the portal', 'help.settings.text': 'In Settings you can choose folders, source profile, conversion and notifications. Under Download, the Engines section shows yt-dlp, aria2c and FFmpeg, with a button to check or update each one.',
      'help.sources.title': '5. Sources and search', 'help.sources.text': 'Change the source above the search box. If a source does not respond, try another one or wait for the automatic pause to end.',
      'help.seasons.title': '6. Series, seasons and episodes', 'help.seasons.text': 'For a series choose the season from the menu beside the title; episodes scroll in the strip and can be downloaded individually.',
      'help.protection.title': '7. Profiles and source protection', 'help.protection.text': 'Hardware analysis suggests a profile. Conservative reduces load, Balanced is the starting point, and Free removes the hourly limit after consent.',
      'help.library.title': '8. Library and naming', 'help.library.text': 'Set folders in Settings → Libraries and define the naming scheme. Completed files are organized automatically.',
      'help.notifications.title': '9. Notifications and updates', 'help.notifications.text': 'Enable general notifications to receive queue events. The panel updates from the bottom of the sidebar, including the installed version, normally without asking for administrator rights.',
      'help.troubleshooting.title': '10. If something does not work', 'help.troubleshooting.text': 'Check the queue, read the log in Settings and run hardware diagnostics. The banner at the top flags yt-dlp or aria2c to update and FFmpeg without a working GPU encoder: fix it under Settings > Download > Engines.',
      'help.note.title': 'Source protection', 'help.note': 'If a source responds slowly or rejects requests, do not increase downloads immediately: temporarily lower the source profile, wait for any automatic pause to end, then try again. The profile limits jobs, segments and requests; it cannot remove a provider block.',
      'updates.check': 'Check for updates', 'home.next': 'Discover what to watch',
      'home.media': 'series, films, anime.', 'home.subtitle': 'Search the catalog, choose audio and subtitles, and send it to your library.',
      'search.placeholder': 'Films, TV series...', 'search.button': 'Search',
      'requests.title': 'Request queue', 'requests.subtitle': 'Approval resolves the title again and verifies its tracks before downloading: a request whose requested audio is missing is set aside, not replaced.', 'requests.toReview': 'To review', 'requests.inProgress': 'In progress', 'requests.all': 'All',
      'downloads.title': 'Downloads', 'downloads.subtitle': 'Each download goes through its stages in order — video, one audio track per language, then merging. The bar follows the downloaded segments.',
      'downloads.refresh': 'Refresh', 'downloads.retryFailed': 'Retry failed', 'downloads.clearDone': 'Remove completed', 'downloads.clearErrors': 'Clear errors',
      'downloads.cancelAll': 'Cancel all', 'downloads.all': 'All', 'downloads.running': 'Running', 'downloads.waiting': 'Waiting', 'downloads.scheduled': 'Scheduled', 'downloads.completed': 'Completed', 'downloads.errors': 'Errors', 'downloads.empty': 'No active downloads',
      'title.related': 'Related', 'title.switch': 'Choose another title', 'title.item': 'Title',
      'nav.archive': 'Archive', 'archive.title': 'Archive', 'archive.subtitle': 'The whole StreamingCommunity catalog, 60 titles at a time.',
      'archive.genre': 'Genre', 'archive.country': 'Country', 'archive.anyGenre': 'All genres', 'archive.anyCountry': 'All countries',
      'archive.filterUnsupported': 'Filter not yet supported for the source archive',
      'archive.count': '{count} titles', 'archive.count.one': '{count} title', 'archive.unavailable': 'Archive unavailable'
    }
  };

  // Shared catalog and title messages; data stays separate from UI labels.
  const pageMessages = {
"settings.hardware.title": {it:"Hardware e suggerimenti",en:"Hardware and recommendations"},
"settings.hardware.hint": {it:"Analizza il computer che esegue il portale e lo stato della sorgente, poi applica il profilo download adatto (Conservativo, Bilanciato o Veloce). Encoder e formato video restano invariati.",en:"Analyze the computer running the portal and the source's health, then apply the matching download profile (Conservative, Balanced or Fast). Video encoder and format are left unchanged."},
"settings.hardware.scan": {it:"Analizza hardware",en:"Analyze hardware"},
"settings.hardware.scanning": {it:"Analisi hardware e verifica encoder in corso…",en:"Analyzing hardware and testing encoders…"},
"settings.hardware.unknown": {it:"Non rilevato",en:"Unknown"},
"settings.hardware.cpu": {it:"CPU: {name} — {cores} core, {threads} thread",en:"CPU: {name} — {cores} cores, {threads} threads"},
"settings.hardware.ram": {it:"RAM: {total} totali, {available} disponibili",en:"RAM: {total} total, {available} available"},
"settings.hardware.gpu": {it:"GPU: {name} — VRAM: {vram}",en:"GPU: {name} — VRAM: {vram}"},
"settings.hardware.noGpu": {it:"GPU: non rilevata (non implica assenza di encoder hardware)",en:"GPU: not detected (hardware encoders may still be available)"},
"settings.hardware.encoders": {it:"Encoder verificati: {encoders}",en:"Verified encoders: {encoders}"},
"settings.hardware.conversion": {it:"Conversione suggerita: {encoder}, {codec}, qualità bilanciata. Parallelismo iniziale consigliato: {count}.",en:"Suggested conversion: {encoder}, {codec}, balanced quality. Suggested initial concurrency: {count}."},
"settings.parallelConversions": {it:"Conversioni GPU simultanee (CPU: 1)",en:"Concurrent GPU conversions (CPU: 1)"},
"settings.hardware.downloads": {it:"Punto di partenza: {count} download simultanei, {workers} segmenti complessivi, {connections} connessioni alla sorgente, {requests} richieste/ora.",en:"Starting point: {count} concurrent downloads, {workers} segments overall, {connections} source connections, {requests} requests/hour."},
"settings.hardware.applied": {it:"Impostazioni consigliate applicate: {count} download simultanei e {workers} segmenti in parallelo.",en:"Recommended settings applied: {count} concurrent downloads and {workers} parallel segments."},
"settings.hardware.advice": {it:"Mantieni Originale per evitare la ricodifica. Per convertire, scegli manualmente l'encoder suggerito e usa il fallback CPU solo se risulta disponibile. Rete, sorgente e disco possono richiedere limiti inferiori; non sono stati misurati.",en:"Keep Original to avoid re-encoding. To convert, manually select the suggested encoder and enable CPU fallback only if available. Network, source and disk may require lower limits; they have not been measured."},
"settings.hardware.partial": {it:"Analisi parziale: alcuni dati non sono disponibili.",en:"Partial analysis: some information is unavailable."},
"settings.hardware.failed": {it:"Analisi hardware non riuscita. Riprova.",en:"Hardware analysis failed. Try again."},
"settings.hardware.noEncoder": {it:"Nessun encoder verificato: mantieni la modalità Originale.",en:"No verified encoder: keep Original mode."},
"settings.hardware.ffmpegOk": {it:"ffmpeg: disponibile",en:"ffmpeg: available"},
"settings.hardware.ffmpegMissing": {it:"ffmpeg: non trovato (necessario per unire i segmenti)",en:"ffmpeg: not found (needed to join segments)"},
"settings.hardware.source": {it:"Sorgente: {pushbacks} rifiuti/rallentamenti nelle ultime 72 ore, {week} negli ultimi 7 giorni (storico di {hours} ore), {requests}/{limit} richieste nell'ultima ora.",en:"Source: {pushbacks} refusals/slowdowns in the last 72 hours, {week} in the last 7 days ({hours}-hour history), {requests}/{limit} requests in the last hour."},
"settings.hardware.capFromEnv": {it:"Limite connessioni imposto da SC_SOURCE_MAX_CONNECTIONS: {cap} (ha precedenza sul profilo).",en:"Connection cap set by SC_SOURCE_MAX_CONNECTIONS: {cap} (overrides the profile)."},
"settings.hardware.budgetFromEnv": {it:"Budget richieste imposto da SC_SOURCE_REQUESTS_PER_HOUR: {limit}/ora (ha precedenza sul profilo).",en:"Request budget set by SC_SOURCE_REQUESTS_PER_HOUR: {limit}/hour (overrides the profile)."},
"settings.hardware.sourcePaused": {it:"Sorgente in pausa in questo momento.",en:"The source is paused right now."},
"settings.hardware.presetApplied": {it:"Profilo {preset} applicato: {count} download simultanei, {workers} segmenti in parallelo, {connections} connessioni alla sorgente, {requests} richieste/ora. Motivo: {reason}",en:"{preset} profile applied: {count} concurrent downloads, {workers} parallel segments, {connections} source connections, {requests} requests/hour. Reason: {reason}"},
"settings.hardware.conservativeRestored": {it:"Profilo Conservativo ripristinato: {count} download simultanei, {workers} segmenti in parallelo, {connections} connessioni alla sorgente, {requests} richieste/ora.",en:"Conservative profile restored: {count} concurrent downloads, {workers} parallel segments, {connections} source connections, {requests} requests/hour."},
"settings.hardware.resetConservative": {it:"Imposta Conservativo",en:"Set Conservative"},
"settings.hardware.queuePaused": {it:"Sorgente in pausa fino alle {time}, la coda riprenderà automaticamente.",en:"Source paused until {time}; the queue will resume automatically."},
"settings.hardware.downgraded": {it:"La sorgente si è fermata più di 3 volte in un'ora: è stato applicato il profilo Conservativo.",en:"The source paused more than 3 times in an hour: the Conservative profile was applied."},
"files.moved": {it:"Spostato: {name}",en:"Moved: {name}"},
"files.movedCount": {it:"{count} file spostati",en:"{count} files moved"},
"files.moveFailedCount": {it:"{count} file non spostati",en:"{count} files could not be moved"},
"files.deletedCount": {it:"{count} file eliminati",en:"{count} files deleted"},
"files.deleteFailedCount": {it:"{count} file non eliminati",en:"{count} files could not be deleted"},
"files.renamed": {it:"Rinominato in: {name}",en:"Renamed to: {name}"},
"files.deleted": {it:"Eliminato: {name}",en:"Deleted: {name}"},
"files.deleteFolder": {it:"Eliminare la cartella \"{name}\" e tutto il suo contenuto?",en:"Delete folder \"{name}\" and all its contents?"},
"files.deleteFile": {it:"Eliminare il file \"{name}\"?",en:"Delete file \"{name}\"?"},
"downloads.pausedCount": {it:"{count} download in pausa — quello in corso termina",en:"{count} downloads paused — the active download will finish"},
"downloads.resumedCount": {it:"{count} download rimessi in coda",en:"{count} downloads queued again"},
"downloads.cancelledCount": {it:"{count} download annullati",en:"{count} downloads cancelled"},
"downloads.removedCount": {it:", {count} eliminati dalla libreria",en:", {count} removed from library"},
"downloads.notQueued": {it:"{count} download non sono stati rimessi in coda",en:"{count} downloads could not be queued again"},
"requests.confirmCancel": {it:"Annullare {count} richieste?",en:"Cancel {count} requests?"},
"updates.badgeHint": {it:"Disponibile la v{version}: apri le note di rilascio",en:"Version {version} available: open release notes"},
"updates.confirmRestart": {it:"Aggiornare il pannello alla v{version}? Verrà riavviato: qualche istante senza interfaccia.",en:"Update the panel to v{version}? It will restart and be unavailable briefly."},
"dynamic.hint0": {it:"Pausa",en:"Pause"},
"dynamic.hint1": {it:"In pausa · riparte quando riprendi il gruppo",en:"Paused · resumes when you resume the group"},
"dynamic.hint2": {it:"Elimina questa notifica",en:"Delete this notification"},
"dynamic.hint3": {it:"Elimina",en:"Delete"},
"dynamic.hint4": {it:"Per aggiornare:",en:"To update:"},
"dynamic.hint12": {it:"In attesa di una verifica da parte di un amministratore.",en:"Waiting for an administrator to review."},
"dynamic.hint13": {it:"Rimuovi dall'elenco",en:"Remove from list"},
"dynamic.hint14": {it:"Metti in pausa: il download in corso finisce, gli altri aspettano",en:"Pause: the active download finishes and the others wait"},
"dynamic.hint15": {it:"Rimetti in coda gli episodi in pausa",en:"Queue paused episodes again"},
"dynamic.hint16": {it:"Annulla tutti i download rimasti del gruppo",en:"Cancel all remaining downloads in the group"},
    'dynamic.selected': {it: '{count} selezionati', en: '{count} selected'},
    'dynamic.selected.one': {it: '{count} selezionato', en: '{count} selected'},
    'dynamic.deleteSelected': {it: 'Eliminare {count} elementi selezionati?', en: 'Delete {count} selected items?'},
    'dynamic.checkedMinutes': {it: 'controllata {count} min fa', en: 'checked {count} min ago'},
    'dynamic.checkedHours': {it: 'controllata {count} h fa', en: 'checked {count} h ago'},
    'dynamic.checkedDays': {it: 'controllata {count} g fa', en: 'checked {count} days ago'},
    'dynamic.newEpisodes': {it: '{count} nuovi episodi trovati', en: '{count} new episodes found'},
    'dynamic.updateVersion': {it: 'Versione {version} disponibile (attuale {current})', en: 'Version {version} available (current {current})'},
    'dynamic.updateConfirm': {it: "Versione {version} verificata. Applicarla? L'applicazione verrà riavviata automaticamente dopo la sostituzione.", en: 'Version {version} verified. Apply it? The application will restart automatically after replacement.'},
    'dynamic.installedVersion': {it: 'Versione installata: v{version}', en: 'Installed version: v{version}'},
    'dynamic.domainUpdated': {it: 'Dominio aggiornato: {domain}', en: 'Domain updated: {domain}'},
"dynamic.extra15": {it:"Nessuna traccia disponibile.",en:"No tracks available."},
"dynamic.extra16": {it:"Nessun download in questo filtro",en:"No downloads match this filter"},
"dynamic.extra17": {it:"Nessun download in corso",en:"No active downloads"},
"dynamic.extra18": {it:"Nessun file trovato",en:"No files found"},
"dynamic.extra19": {it:"Ricerca...",en:"Searching..."},
"dynamic.extra20": {it:"Controllo...",en:"Checking..."},
"dynamic.extra21": {it:"Nessuna notifica.",en:"No notifications."},
"dynamic.extra22": {it:"Nessuna nota di rilascio.",en:"No release notes."},
"dynamic.extra23": {it:"Nuova richiesta",en:"New request"},
"dynamic.extra24": {it:"Richiesta già presente",en:"Request already exists"},
"dynamic.extra25": {it:"Richiesta approvata",en:"Request approved"},
"dynamic.extra26": {it:"Richiesta rifiutata",en:"Request rejected"},
"dynamic.extra27": {it:"Richiesta in download",en:"Request downloading"},
"dynamic.extra28": {it:"Richiesta completata",en:"Request completed"},
"dynamic.extra29": {it:"Richiesta fallita",en:"Request failed"},
"dynamic.extra30": {it:"Richiesta da verificare",en:"Request needs attention"},
"dynamic.extra31": {it:"Download completato",en:"Download completed"},
"dynamic.extra32": {it:"Download fallito",en:"Download failed"},
"dynamic.extra33": {it:"Stagione o serie completata",en:"Season or series completed"},
"dynamic.extra34": {it:"Stagione o serie fallita",en:"Season or series failed"},
"dynamic.extra35": {it:"Serie seguita da approvare",en:"Followed series needs approval"},
"dynamic.extra36": {it:"Serie approvata",en:"Series approved"},
"dynamic.extra37": {it:"Lingue diverse su una serie seguita",en:"Different languages on a followed series"},
"dynamic.extra38": {it:"Nuovo dominio trovato",en:"New domain found"},
"dynamic.extra39": {it:"Dominio aggiornato",en:"Domain updated"},
"dynamic.extra40": {it:"Hook fallito",en:"Hook failed"},
"dynamic.extra41": {it:"Richieste",en:"Requests"},
"dynamic.extra42": {it:"Download diretti",en:"Direct downloads"},
"dynamic.extra44": {it:"Sorgente",en:"Source"},
"dynamic.extra45": {it:"Approva",en:"Approve"},
"dynamic.extra46": {it:"Rifiuta",en:"Reject"},
"dynamic.extra47": {it:"Correggi",en:"Correct"},
"dynamic.extra49": {it:"In coda",en:"Queued"},
"dynamic.extra50": {it:"Lancia subito",en:"Start now"},
"dynamic.extra51": {it:"Interrompi",en:"Stop"},
"dynamic.extra52": {it:"Rimuovi dall’elenco",en:"Remove from list"},
"dynamic.extra53": {it:"Riprendi",en:"Resume"},
"dynamic.ui0": {it:"Riconnessione...",en:"Reconnecting..."},
"dynamic.ui1": {it:"Programmato",en:"Scheduled"},
"dynamic.ui2": {it:"In attesa",en:"Waiting"},
"dynamic.ui3": {it:"In pausa",en:"Paused"},
"dynamic.ui4": {it:"In corso",en:"Running"},
"dynamic.ui5": {it:"Finalizzazione",en:"Finalizing"},
"dynamic.ui6": {it:"Conversione",en:"Conversion"},
"dynamic.ui7": {it:"Unione",en:"Merging"},
"dynamic.ui8": {it:"Completato",en:"Completed"},
"dynamic.ui9": {it:"Errore",en:"Error"},
"dynamic.ui10": {it:"Annullato",en:"Cancelled"},
"dynamic.ui11": {it:"Fine",en:"Done"},
"dynamic.ui12": {it:"Approvata",en:"Approved"},
"dynamic.ui13": {it:"In download",en:"Downloading"},
"dynamic.ui14": {it:"Completata",en:"Completed"},
"dynamic.ui15": {it:"Già in libreria",en:"Already in library"},
"dynamic.ui16": {it:"Rifiutata",en:"Rejected"},
"dynamic.ui17": {it:"Fallita",en:"Failed"},
"dynamic.ui18": {it:"Annullata",en:"Cancelled"},
"dynamic.ui19": {it:"Da verificare",en:"Needs attention"},
"dynamic.ui61": {it:"Errore di rete",en:"Network error"},
"dynamic.ui65": {it:"Operazione fallita",en:"Operation failed"},
"dynamic.ui66": {it:"Percorso cartella di destinazione (vuoto = radice):",en:"Destination folder path (empty = root):"},
"dynamic.ui67": {it:"Errore ricerca",en:"Search failed"},
"dynamic.ui68": {it:"radice",en:"root"},
"dynamic.ui69": {it:"Nuovo nome:",en:"New name:"},
"dynamic.ui70": {it:"File spostato",en:"File moved"},
"dynamic.ui71": {it:"File eliminato",en:"File deleted"},
"dynamic.ui72": {it:"Rinominato",en:"Renamed"},
"dynamic.ui73": {it:"Richiesta corretta — approvala per riprovare",en:"Request corrected — approve it to retry"},
"dynamic.ui74": {it:"Nessuna traccia rilevata all’ultimo tentativo",en:"No tracks detected on the last attempt"},
"dynamic.ui75": {it:"Nessuna richiesta da mostrare.",en:"No requests to show."},
"dynamic.ui76": {it:"Non hai ancora richiesto niente.",en:"You have not requested anything yet."},
"dynamic.ui77": {it:"Nessuna richiesta in questa categoria.",en:"No requests in this category."},
"dynamic.ui78": {it:"Nessuna nota pubblicata.",en:"No release notes published."},
"dynamic.ui79": {it:"Aggiorna il programma portable conservando il vecchio EXE come backup.",en:"Update the portable app, keeping the old EXE as a backup."},
"dynamic.ui80": {it:"Per questa distribuzione scarica la release ed esegui l’aggiornamento guidato.",en:"Download the release and run the update wizard for this distribution."},
"dynamic.ui81": {it:"Aggiornamento diretto disponibile solo dal pannello locale portable.",en:"Direct updates are available only from the local portable panel."},
"dynamic.ui82": {it:"Scaricare e verificare la nuova versione portable?",en:"Download and verify the new portable version?"},
"dynamic.ui83": {it:"Aggiornamento fallito",en:"Update failed"},
"dynamic.updateInstalledButton": {it:"Aggiorna app",en:"Update app"},
"dynamic.updateInstalledHint": {it:"Aggiorna l’app installata conservando il vecchio EXE come backup.",en:"Update the installed app, keeping the old EXE as a backup."},
"dynamic.updateUacHint": {it:"Aggiorna l’app conservando il vecchio EXE come backup. Windows potrebbe chiedere la conferma dell’amministratore (UAC): accettala per completare l’aggiornamento.",en:"Update the app, keeping the old EXE as a backup. Windows may show an administrator (UAC) prompt: accept it to complete the update."},
"dynamic.updateInstalledAsk": {it:"Scaricare e verificare la nuova versione dell’app?",en:"Download and verify the new version of the app?"},
"dynamic.updateRestarting": {it:"Aggiornamento installato. L’app si sta riavviando automaticamente.",en:"Update installed. The app is restarting automatically."},
"dynamic.updateUacWaiting": {it:"Conferma la richiesta di Windows (UAC) per installare l’aggiornamento…",en:"Confirm the Windows (UAC) prompt to install the update…"},
"dynamic.ui84": {it:"Download e verifica in corso…",en:"Downloading and verifying…"},
"dynamic.ui85": {it:"Aggiornamento annullato. Nessun file dell’app sostituito.",en:"Update cancelled. No application files were replaced."},
"dynamic.ui86": {it:"Aggiornamento non riuscito",en:"Update unsuccessful"},
"dynamic.ui87": {it:"Nessun aggiornamento disponibile.",en:"No updates available."},
"dynamic.ui88": {it:"Controllo aggiornamenti non disponibile.",en:"Update check unavailable."},
"dynamic.ui89": {it:"Eliminazione fallita",en:"Deletion failed"},
"dynamic.ui90": {it:"Notifiche eliminate",en:"Notifications deleted"},
"dynamic.ui91": {it:"Domain non configurato",en:"Domain not configured"},
"domain.badge.paused": {it:"sorgente in pausa",en:"source paused"},
"domain.badge.unverified": {it:"non verificato",en:"not verified"},
"domain.badge.verifiedAgo": {it:"Ultima verifica riuscita {age} fa",en:"Last successful check {age} ago"},
"domain.badge.neverVerified": {it:"Nessuna verifica riuscita in questa sessione",en:"No successful check in this session"},
"dynamic.ui92": {it:"Impossibile applicare il dominio",en:"Unable to apply domain"},
"dynamic.ui93": {it:"Annulla",en:"Cancel"},
"dynamic.ui94": {it:"Conferma",en:"Confirm"},
"dynamic.ui95": {it:"Chiudi",en:"Close"},
"dynamic.ui96": {it:"Salva",en:"Save"},
"dynamic.ui97": {it:"Riprova",en:"Retry"},
"dynamic.ui98": {it:"Aggiorna",en:"Refresh"},
"dynamic.ui99": {it:"Caricamento...",en:"Loading..."},
"catalog.genre0": {it:"Azione",en:"Action"},
"catalog.genre1": {it:"Avventura",en:"Adventure"},
"catalog.genre2": {it:"Animazione",en:"Animation"},
"catalog.genre3": {it:"Commedia",en:"Comedy"},
"catalog.genre4": {it:"Crime",en:"Crime"},
"catalog.genre5": {it:"Documentario",en:"Documentary"},
"catalog.genre6": {it:"Dramma",en:"Drama"},
"catalog.genre7": {it:"Drammatico",en:"Drama"},
"catalog.genre8": {it:"Famiglia",en:"Family"},
"catalog.genre9": {it:"Fantasy",en:"Fantasy"},
"catalog.genre10": {it:"Fantascienza",en:"Science fiction"},
"catalog.genre11": {it:"Horror",en:"Horror"},
"catalog.genre12": {it:"Mistero",en:"Mystery"},
"catalog.genre13": {it:"Musica",en:"Music"},
"catalog.genre14": {it:"Romance",en:"Romance"},
"catalog.genre15": {it:"Romantico",en:"Romance"},
"catalog.genre16": {it:"Storia",en:"History"},
"catalog.genre17": {it:"Thriller",en:"Thriller"},
"catalog.genre18": {it:"Guerra",en:"War"},
"catalog.genre19": {it:"Western",en:"Western"},
"catalog.genre20": {it:"Sci-Fi & Fantasy",en:"Sci-Fi & Fantasy"},
"catalog.genre21": {it:"Action & Adventure",en:"Action & Adventure"},
"catalog.genre22": {it:"Bambini",en:"Kids"},
"catalog.genre23": {it:"Film TV",en:"TV movie"},

    "catalog.all": {it: "Tutti", en: "All"},
    "catalog.movie": {it: "Film", en: "Film"},
    "catalog.tv": {it: "Serie TV", en: "TV series"},
    "catalog.special": {it: "Speciale", en: "Special"},
    "catalog.specials": {it: "Speciali", en: "Specials"},
    "catalog.dubbed": {it: "Solo doppiati IT", en: "Italian dubbed only"},
    "anime.locale": {it: "it-IT", en: "en-GB"},
    "anime.home": {it: "In evidenza", en: "Highlights"},
    "anime.latest": {it: "Ultimi episodi", en: "Latest episodes"},
    "anime.archive": {it: "Archivio AnimeUnity", en: "AnimeUnity archive"},
    "anime.calendar": {it: "Palinsesto / Calendario", en: "Schedule / Calendar"},
    "anime.latest_animes": {it: "Ultimi anime aggiunti", en: "Recently added anime"},
    "anime.upcoming": {it: "Anime in arrivo", en: "Upcoming anime"},
    "anime.top_day": {it: "Più visti oggi", en: "Most watched today"},
    "anime.top_week": {it: "Più visti della settimana", en: "Most watched this week"},
    "anime.top_month": {it: "Più visti del mese", en: "Most watched this month"},
    "anime.perPage": {it: "Card per pagina", en: "Cards per page"},
    "anime.page": {it: "Pagina", en: "Page"},
    "anime.entries": {it: "risultati", en: "results"},
    "anime.order": {it: "Ordina per", en: "Order by"},
    "anime.sort.title_az": {it: "Titolo A–Z", en: "Title A–Z"},
    "anime.sort.title_za": {it: "Titolo Z–A", en: "Title Z–A"},
    "anime.sort.latest": {it: "Ultime aggiunte", en: "Recently added"},
    "anime.sort.score": {it: "Valutazione", en: "Rating"},
    "anime.sort.views": {it: "Visualizzazioni", en: "Views"},
    "anime.scheduleNote": {it: "Uscite previste dalla sorgente · orari di Roma", en: "Scheduled releases from the source · Rome time"},
    "anime.legacyCalendar": {it: "Il calendario non è disponibile nel vecchio formato della sorgente.", en: "The calendar is unavailable in the legacy source format."},
    "anime.legacySection": {it: "Questa sezione non è disponibile nel vecchio formato. Usa Archivio AnimeUnity.", en: "This section is unavailable in the legacy format. Use the AnimeUnity archive."},
    "anime.undetermined": {it: "Data da definire", en: "Date to be announced"},
    "anime.today": {it: "Oggi", en: "Today"},
    "anime.episode": {it: "Episodio", en: "Episode"},
    "anime.nextEpisode": {it: "Prossimo episodio", en: "Next episode"},
    "anime.paused": {it: "In pausa fino al", en: "Paused until"},
    "anime.aired": {it: "Pubblicato", en: "Released"},
    "anime.late": {it: "In ritardo", en: "Delayed"},
    "anime.day.monday": {it: "Lunedì", en: "Monday"},
    "anime.day.tuesday": {it: "Martedì", en: "Tuesday"},
    "anime.day.wednesday": {it: "Mercoledì", en: "Wednesday"},
    "anime.day.thursday": {it: "Giovedì", en: "Thursday"},
    "anime.day.friday": {it: "Venerdì", en: "Friday"},
    "anime.day.saturday": {it: "Sabato", en: "Saturday"},
    "anime.day.sunday": {it: "Domenica", en: "Sunday"},
    "anime.day.undefined": {it: "Data da definire", en: "Date to be announced"},
    "search.animePlaceholder": {it: "Cerca anime...", en: "Search anime..."},
    "search.loading": {it: "Carico...", en: "Loading..."},
    "search.empty": {it: "Nessun risultato.", en: "No results."},
    "search.noMore": {it: "Nessun altro risultato", en: "No more results"},
    "search.networkError": {it: "Errore di rete", en: "Network error"},
    "catalog.title": {it: "Catalogo", en: "Catalog"},
    "catalog.home": {it: "Torna alla home", en: "Back to home"},
    "catalog.more": {it: "Carica altri", en: "Load more"},
    "catalog.browse": {it: "Sfoglia tutti", en: "Browse all"},
    "catalog.moreGenres": {it: "Carica altri generi", en: "Load more genres"},
    "catalog.retrySections": {it: "Riprova sezioni non disponibili", en: "Retry unavailable sections"},
    "catalog.empty": {it: "Nessun titolo disponibile.", en: "No titles available."},
    "catalog.unavailable": {it: "Catalogo non disponibile", en: "Catalog unavailable"},
    "catalog.upcoming": {it: "In arrivo", en: "Coming soon"},
    "catalog.upcomingSeason": {it: "Nuova stagione in arrivo", en: "New season coming soon"},
    "catalog.preview": {it: "Anteprima", en: "Preview"},
    "catalog.previous": {it: "Titoli precedenti", en: "Previous titles"},
    "catalog.next": {it: "Titoli successivi", en: "Next titles"},
    "catalog.trending": {it: "Di tendenza", en: "Trending"},
    "catalog.latest": {it: "Aggiunti di recente", en: "Recently added"},
    "catalog.recentlyAdded": {it: "Aggiunto di recente", en: "Recently added"},
    "catalog.top10": {it: "Top 10 di oggi", en: "Today's top 10"},
    "catalog.latestEpisodes": {it: "Ultimi episodi", en: "Latest episodes"},
    "catalog.featured": {it: "In evidenza", en: "Featured"},
    "catalog.latestAnimes": {it: "Ultimi anime aggiunti", en: "Latest anime added"},
    "catalog.upcomingAnimes": {it: "Anime in arrivo", en: "Upcoming anime"},
    "catalog.topAnimeDay": {it: "Anime più visti oggi", en: "Most watched anime today"},
    "catalog.topAnimeWeek": {it: "Anime più visti della settimana", en: "Most watched anime this week"},
    "catalog.topAnimeMonth": {it: "Anime più visti del mese", en: "Most watched anime this month"},
    "catalog.pending": {it: "Richiesto", en: "Requested"},
    "catalog.approved": {it: "Approvato", en: "Approved"},
    "catalog.downloading": {it: "In download", en: "Downloading"},
    "catalog.inLibrary": {it: "In libreria", en: "In library"},
    "catalog.denied": {it: "Rifiutato", en: "Rejected"},
    "catalog.failed": {it: "Fallito", en: "Failed"},
    "catalog.attention": {it: "Attenzione", en: "Attention"},
    "catalog.cancelled": {it: "Annullato", en: "Cancelled"},
    "title.episodes": {it: "Episodi", en: "Episodes"},
    "title.about": {it: "Descrizione", en: "Description"},
    "title.tracks": {it: "Tracce", en: "Tracks"},
    "title.back": {it: "Torna alla ricerca", en: "Back to search"},
    "title.unavailable": {it: "In arrivo: contenuto non ancora disponibile", en: "Coming soon: content not yet available"},
    "title.upcomingOn": {it: "In arrivo il {date}", en: "Coming on {date}"},
    "title.ratingValue": {it: "Valutazione {score}", en: "Rating {score}"},
    "title.request": {it: "Richiedi", en: "Request"},
    "title.schedule": {it: "Programma", en: "Schedule"},
    "title.download": {it: "Scarica", en: "Download"},
    "title.scopeEpisodes": {it: " tutti gli episodi", en: " all episodes"},
    "title.scopeSeries": {it: " la serie", en: " series"},
    "title.scopeSeason": {it: " la stagione", en: " season"},
    "title.scheduleHint": {it: "Lascia vuoto per scaricare subito", en: "Leave empty to download now"},
    "title.tracksHint": {it: "Scegli audio e sottotitoli", en: "Choose audio and subtitles"},
    "title.noPlot": {it: "Nessuna descrizione disponibile per questo titolo.", en: "No description available for this title."},
    "settings.tmdb.title": {it: "Trame in inglese (TMDB)", en: "English synopses (TMDB)"},
    "settings.tmdb.hint": {it: "Con la lingua inglese le trame vengono da TMDB. Serve una chiave API gratuita, da creare su themoviedb.org. Senza chiave resta la trama italiana.", en: "With English selected, synopses come from TMDB. It needs a free API key, created on themoviedb.org. Without a key the Italian synopsis stays."},
    "settings.tmdb.placeholder": {it: "API Key o Read Access Token", en: "API Key or Read Access Token"},
    "settings.tmdb.save": {it: "Salva chiave", en: "Save key"},
    "settings.tmdb.remove": {it: "Rimuovi", en: "Remove"},
    "settings.tmdb.configured": {it: "Chiave impostata (termina con {hint}).", en: "Key set (ends with {hint})."},
    "settings.tmdb.notConfigured": {it: "Nessuna chiave impostata.", en: "No key set."},
    "settings.tmdb.builtin": {it: "Traduzioni inglesi attive.", en: "English synopses are on."},
    "settings.tmdb.empty": {it: "Incolla la chiave prima di salvarla.", en: "Paste the key before saving it."},
    "settings.tmdb.confirmRemove": {it: "Rimuovere la chiave TMDB? Le trame torneranno in italiano.", en: "Remove the TMDB key? Synopses will go back to Italian."},
    "settings.tmdb.removed": {it: "Chiave TMDB rimossa.", en: "TMDB key removed."},
    "title.person": {it: "Cerca informazioni su {name}", en: "Search for information about {name}"},
    "title.directors": {it: "Regia", en: "Directors"},
    "title.cast": {it: "Interpreti", en: "Cast"},
    "title.readingTracks": {it: "Lettura delle tracce…", en: "Reading tracks…"},
    "title.selectAll": {it: "Seleziona tutte", en: "Select all"},
    "title.none": {it: "Nessuno", en: "None"},
    "title.originalOnly": {it: "solo la traccia originale", en: "original track only"},
    "title.subtitles": {it: "Sottotitoli", en: "Subtitles"},
    "title.noSubtitles": {it: "nessun sottotitolo disponibile", en: "no subtitles available"},
    "title.trackNote": {it: "Vale per ogni download avviato da questa pagina. Una lingua audio mai presente nel file non viene sostituita con un'altra: la richiesta si ferma e la guarda una persona.", en: "Applies to every download started from this page. If a requested audio language is missing from the file, it is not replaced: the request is paused for review."},
    "title.originalName": {it: "Titolo originale", en: "Original title"},
    "title.year": {it: "Anno", en: "Year"},
    "title.seasons": {it: "Stagioni", en: "Seasons"},
    "title.runtime": {it: "Durata", en: "Runtime"},
    "title.status": {it: "Stato", en: "Status"},
    "title.releaseSeason": {it: "Stagione di uscita", en: "Release season"},
    "title.quality": {it: "Qualità", en: "Quality"},
    "title.genre": {it: "Genere", en: "Genre"},
    "title.playTrailer": {it: "Riproduci il trailer", en: "Play trailer"},
    "files.playerStop": {it: "Stop", en: "Stop"},
    "title.episodesUnavailable": {it: "In arrivo: episodi non ancora disponibili.", en: "Coming soon: episodes not yet available."},
    "title.onlyMissing": {it: "Solo mancanti", en: "Missing only"},
    "title.skipHint": {it: "Salta gli episodi il cui file è già in libreria", en: "Skip episodes whose files are already in the library"},
    "title.loadingEpisodes": {it: "Caricamento episodi…", en: "Loading episodes…"},
    "title.noEpisodes": {it: "Nessun episodio in questa stagione.", en: "No episodes in this season."},
    "title.raiPreparing": {it: "Preparazione download RaiPlay…", en: "Preparing RaiPlay downloads…"},
    "title.raiConfirm": {it: "Scaricare {scope} di {title}? Verrà creato un download per ogni episodio disponibile.", en: "Download {scope} of {title}? Each available episode will have its own download."},
    "title.raiQueued": {it: "Download accodati: {count}.", en: "Downloads queued: {count}."},
    "title.raiUnavailable": {it: "Stagioni non disponibili: {seasons}.", en: "Unavailable seasons: {seasons}."},
    "title.alreadyInLibrary": {it: "Già in libreria", en: "Already in library"},
    "title.noRequests": {it: "Nessun episodio da richiedere", en: "No episodes to request"},
    "title.requestFailed": {it: "Richiesta non riuscita", en: "Request failed"},
    "title.sourceUnavailable": {it: "Sorgente non raggiungibile", en: "Source unreachable"},
    "title.downloadsLink": {it: "Vai ai download", en: "Go to downloads"},
    "title.startError": {it: "Errore avviando i download", en: "Error starting downloads"},
    "title.allOwned": {it: "Tutti gli episodi della stagione sono già in libreria", en: "All episodes in this season are already in the library"},
    "title.planAction": {it: "Programmare", en: "Schedule"},
    "title.queueAction": {it: "Aggiungere alla coda", en: "Queue"},
    "title.skipNote": {it: ", saltando quelli già in libreria", en: ", skipping episodes already in the library"},
    "title.seasonCount.one": {it: "{count} stagione", en: "{count} season"},
    "title.seasonCount.other": {it: "{count} stagioni", en: "{count} seasons"},
    "title.episodeCount.one": {it: "{count} episodio", en: "{count} episode"},
    "title.episodeCount.other": {it: "{count} episodi", en: "{count} episodes"},
    "title.seasonEpisodes": {it: "{count} episodi in S{season}", en: "{count} episodes in S{season}"},
    "title.episodeFacts": {it: "Episodi (S{season})", en: "Episodes (S{season})"},
    "title.owned": {it: "({count} già presenti)", en: "({count} already in library)"},
    "title.season": {it: "Stagione {season}", en: "Season {season}"},
    "title.episode": {it: "Episodio {number}", en: "Episode {number}"},
    "title.requestSeasonConfirm": {it: "Richiedere tutti i {count} episodi della stagione {season}?", en: "Request all {count} episodes of season {season}?"},
    "title.requests.one": {it: "{count} richiesta", en: "{count} request"},
    "title.requests.other": {it: "{count} richieste", en: "{count} requests"},
    "title.joined": {it: "{count} già in coda", en: "{count} already queued"},
    "title.availableMessage": {it: "{title} è già in libreria.", en: "{title} is already in the library."},
    "title.requestedMessage": {it: "{title} era già stato richiesto: sarai avvisato.", en: "{title} has already been requested: you will be notified."},
    "title.requestSent": {it: "Richiesta inviata: {title}", en: "Request sent: {title}"},
    "title.scheduled": {it: "Programmato: {title}", en: "Scheduled: {title}"},
    "title.scheduledDate": {it: "Programmato: {title} — {date}", en: "Scheduled: {title} — {date}"},
    "title.started": {it: "Download avviato: {title}", en: "Download started: {title}"},
    "title.queued": {it: "In coda: {title}", en: "Queued: {title}"},
    "title.skipped": {it: ", {count} già in libreria", en: ", {count} already in library"},
    "title.batchScheduled": {it: "{count} episodi programmati", en: "{count} episodes scheduled"},
    "title.batchQueued": {it: "{count} episodi in coda", en: "{count} episodes queued"},
    "title.confirmMissing": {it: "{action} i {count} episodi mancanti della stagione {season}?", en: "{action} the {count} missing episodes of season {season}?"},
    "title.confirmSeason": {it: "{action} tutti i {count} episodi della stagione {season}?", en: "{action} all {count} episodes of season {season}?"},
    "title.confirmSeries": {it: "{action} tutte le {count} stagioni{note}?", en: "{action} all {count} seasons{note}?"},
    "title.confirmAnime": {it: "{action} tutti i {count} episodi{note}?", en: "{action} all {count} episodes{note}?"},
    "title.actorQuery": {it: "informazioni attore", en: "actor information"},
    "title.forced": {it: "(forzati)", en: "(forced)"},
  };
  Object.entries(pageMessages).forEach(([key, values]) => {
    translations.it[key] = values.it;
    translations.en[key] = values.en;
  });
  let activeLanguage;

  // Central catalog for the login and settings pages.
  const pageCatalog = [
  {
    "key": "settings.settings",
    "it": "Impostazioni",
    "en": "Settings"
  },
  {
    "key": "settings.source.libraries.and.naming.templates.determine.where.files",
    "it": "Sorgente, librerie e schema dei nomi decidono dove finiscono i file e come si chiamano. Ogni sezione si salva da sé.",
    "en": "Source, libraries and naming templates determine where files are stored and how they are named. Each section saves independently."
  },
  {
    "key": "settings.source",
    "it": "Sorgente",
    "en": "Source"
  },
  {
    "key": "settings.libraries",
    "it": "Librerie",
    "en": "Libraries"
  },
  {
    "key": "settings.associations",
    "it": "Associazioni",
    "en": "Associations"
  },
  {
    "key": "settings.naming",
    "it": "Nomi",
    "en": "Naming"
  },
  {
    "key": "settings.access",
    "it": "Accesso",
    "en": "Access"
  },
  {
    "key": "settings.notifications",
    "it": "Notifiche",
    "en": "Notifications"
  },
  {
    "key": "settings.the.domain.the.panel.uses.to.search.and",
    "it": "Il dominio da cui il pannello cerca e scarica. Salvando viene verificato.",
    "en": "The domain the panel uses to search and download. It is verified when saved."
  },
  {
    "key": "settings.domain",
    "it": "Domain",
    "en": "Domain"
  },
  {
    "key": "settings.verify.and.save",
    "it": "Verifica e salva",
    "en": "Verify and save"
  },
  {
    "key": "settings.other.hosts",
    "it": "Altri host",
    "en": "Other hosts"
  },
  {
    "key": "settings.animeunity.and.the.video.server.also.change.domains",
    "it": "Anche AnimeUnity e il server video possono cambiare dominio. Il server video viene letto automaticamente dalla sorgente a ogni download: lascialo vuoto nella configurazione normale. Compilalo solo come override avanzato quando la sorgente indica un host video non raggiungibile; non usare il dominio del portale. Un campo vuoto ripristina il comportamento automatico.",
    "en": "AnimeUnity and the video server can also change domains. The video server is read automatically from the source for each download: leave it empty for normal use. Set it only as an advanced override when the source returns an unreachable video host; do not use the portal domain. Leave it empty to restore automatic behavior."
  },
  {
    "key": "settings.video.server",
    "it": "Server video",
    "en": "Video server"
  },
  {
    "key": "settings.automatic.from.source",
    "it": "Automatico (dalla sorgente)",
    "en": "Automatic (from source)"
  },
  {
    "key": "settings.automatic.recovery",
    "it": "Recupero automatico",
    "en": "Automatic recovery"
  },
  {
    "key": "settings.the.source.domain.changes.every.few.weeks.the",
    "it": "Il dominio della sorgente cambia ogni poche settimane. Il pannello può accorgersene e proporre quello nuovo, dopo averlo verificato.",
    "en": "The source domain changes every few weeks. The panel can detect this and suggest a new domain after verifying it."
  },
  {
    "key": "settings.the.domain.is.read.from.the.streaming.community",
    "it": "Il dominio viene letto dal canale Telegram Streaming_community_sito e da una pagina esterna. Vengono presi in considerazione solo domini di secondo livello con un nome riconosciuto, e solo se rispondono davvero come la sorgente attesa. Con l’applicazione automatica attiva nessuno rilegge quella scelta prima che abbia effetto.",
    "en": "The domain is read from the Streaming_community_sito Telegram channel and an external page. Only second-level domains with a recognized name are considered, and only if they respond as the expected source. With automatic application enabled, the choice takes effect without manual review."
  },
  {
    "key": "settings.check.when.the.source.is.unresponsive",
    "it": "Controlla il dominio all'avvio e periodicamente",
    "en": "Check the domain at startup and periodically"
  },
  {
    "key": "settings.apply.the.discovered.domain.without.asking",
    "it": "Applica il dominio trovato senza chiedere",
    "en": "Apply the discovered domain without asking"
  },
  {
    "key": "settings.check.interval.minutes",
    "it": "Intervallo del controllo (minuti)",
    "en": "Check interval (minutes)"
  },
  {
    "key": "settings.save",
    "it": "Salva",
    "en": "Save"
  },
  {
    "key": "settings.check.now",
    "it": "Controlla ora",
    "en": "Check now"
  },
  {
    "key": "settings.application.log",
    "it": "Log applicazione",
    "en": "Application log"
  },
  {
    "key": "settings.latest.events.in.the.current.session.automatically.refreshed",
    "it": "Ultimi eventi della sessione corrente. Aggiornamento automatico ogni 3 secondi.",
    "en": "Latest events in the current session. Automatically refreshed every 3 seconds."
  },
  {
    "key": "settings.refresh",
    "it": "Aggiorna",
    "en": "Refresh"
  },
  {
    "key": "settings.default.download.folder",
    "it": "Cartella download predefinita",
    "en": "Default download folder"
  },
  {
    "key": "settings.used.for.new.downloads.without.a.specific.library",
    "it": "Usata per i nuovi download che non hanno una libreria specifica. I file esistenti restano nella cartella precedente.",
    "en": "Used for new downloads without a specific library. Existing files remain in the previous folder."
  },
  {
    "key": "settings.full.folder.path",
    "it": "Percorso completo della cartella",
    "en": "Full folder path"
  },
  {
    "key": "settings.browse",
    "it": "Sfoglia…",
    "en": "Browse…"
  },
  {
    "key": "settings.save.folder",
    "it": "Salva cartella",
    "en": "Save folder"
  },
  {
    "key": "settings.media.libraries",
    "it": "Librerie multimediali",
    "en": "Media libraries"
  },
  {
    "key": "settings.where.downloaded.files.are.stored.with.one.folder",
    "it": "Dove finiscono i file scaricati, una cartella per tipo di contenuto.",
    "en": "Where downloaded files are stored, with one folder for each content type."
  },
  {
    "key": "settings.docker.requires.the.path.inside.the.container",
    "it": "Su Docker serve il percorso interno al container",
    "en": "Docker requires the path inside the container"
  },
  {
    "key": "settings.that.is",
    "it": ", cioè",
    "en": ", that is"
  },
  {
    "key": "settings.for.example",
    "it": "— per esempio",
    "en": "— for example"
  },
  {
    "key": "settings.the.host.path",
    "it": ". Il percorso dell’host (",
    "en": ". The host path ("
  },
  {
    "key": "settings.belongs.in",
    "it": ") va nel",
    "en": ") belongs in"
  },
  {
    "key": "settings.not.here.it.is.the.part.before.the",
    "it": ", non qui: è la parte a sinistra dei due punti nel volume montato su",
    "en": ", not here: it is the part before the colon in the volume mounted at"
  },
  {
    "key": "settings.add.library",
    "it": "Aggiungi libreria",
    "en": "Add library"
  },
  {
    "key": "settings.excluded.folders",
    "it": "Cartelle escluse",
    "en": "Excluded folders"
  },
  {
    "key": "settings.comma.separated.names.ignored.when.browsing.libraries",
    "it": "Nomi separati da virgola, ignorati sfogliando le librerie.",
    "en": "Comma-separated names, ignored when browsing libraries."
  },
  {
    "key": "settings.save.libraries.and.folders",
    "it": "Salva librerie e cartelle",
    "en": "Save libraries and folders"
  },
  {
    "key": "settings.titles.and.folders",
    "it": "Titoli e cartelle",
    "en": "Titles and folders"
  },
  {
    "key": "settings.which.library.folder.contains.each.title.the.panel",
    "it": "Quale cartella della libreria contiene quale titolo. Il pannello le registra da solo a fine download, e riconosce le cartelle più vecchie della stessa serie salvate con un anno diverso. Qui si correggono: cambiare ID o cartella sostituisce l’associazione, e quella vecchia non viene più proposta. Nessun file viene spostato o rinominato.",
    "en": "Which library folder contains each title. The panel records associations after downloading and recognizes older folders for the same series saved with a different year. Correct them here: changing the ID or folder replaces the association, and the old one is no longer suggested. No files are moved or renamed."
  },
  {
    "key": "settings.all",
    "it": "Tutte",
    "en": "All"
  },
  {
    "key": "settings.matched.by.year",
    "it": "Riconosciute per anno",
    "en": "Matched by year"
  },
  {
    "key": "settings.set.manually",
    "it": "Impostate a mano",
    "en": "Set manually"
  },
  {
    "key": "settings.missing.folder",
    "it": "Cartella mancante",
    "en": "Missing folder"
  },
  {
    "key": "settings.check.folders",
    "it": "Verifica cartelle",
    "en": "Check folders"
  },
  {
    "key": "settings.excluded.associations",
    "it": "Associazioni escluse (",
    "en": "Excluded associations ("
  },
  {
    "key": "settings.corrected.or.removed.pairs.the.panel.no.longer",
    "it": "Coppie corrette o rimosse. Il pannello non le ripropone; ripristinarne una la rende di nuovo riconoscibile in automatico.",
    "en": "Corrected or removed pairs. The panel no longer suggests them; restoring a pair enables automatic recognition again."
  },
  {
    "key": "settings.filter",
    "it": "Filtro",
    "en": "Filter"
  },
  {
    "key": "settings.search.title.or.folder",
    "it": "Cerca titolo o cartella",
    "en": "Search title or folder"
  },
  {
    "key": "settings.look.for.renamed.or.removed.folders",
    "it": "Cerca le cartelle rinominate o rimosse",
    "en": "Look for renamed or removed folders"
  },
  {
    "key": "settings.naming.templates",
    "it": "Schema dei nomi",
    "en": "Naming templates"
  },
  {
    "key": "settings.how.folders.and.files.are.named.available.placeholders",
    "it": "Come vengono chiamati cartelle e file. Segnaposto disponibili:",
    "en": "How folders and files are named. Available placeholders:"
  },
  {
    "key": "settings.zero.padded",
    "it": "(con lo zero),",
    "en": "(zero-padded),"
  },
  {
    "key": "settings.zero.padded.text.in.square.brackets.appears.only",
    "it": "(con lo zero). Quello che sta fra parentesi quadre compare solo se i segnaposto al suo interno hanno un valore:",
    "en": "(zero-padded). Text in square brackets appears only when its placeholders have a value:"
  },
  {
    "key": "settings.disappears.entirely.when.the.year.is.unknown",
    "it": "sparisce del tutto quando l’anno non è noto.",
    "en": "disappears entirely when the year is unknown."
  },
  {
    "key": "settings.the.field.suggestions.are.the.defaults.and.follow",
    "it": "I valori suggeriti nei campi sono quelli predefiniti e seguono la struttura raccomandata dalla",
    "en": "The field suggestions are the defaults and follow the structure recommended by the"
  },
  {
    "key": "settings.official.jellyfin.documentation",
    "it": "documentazione ufficiale di Jellyfin",
    "en": "official Jellyfin documentation"
  },
  {
    "key": "settings.and",
    "it": "e",
    "en": "and"
  },
  {
    "key": "settings.with.the.extension.determined.by.the.output.format",
    "it": ", con l’estensione decisa dal formato di uscita. Cambiali solo se la tua libreria segue una convenzione diversa: Jellyfin riconosce quella sopra senza configurazione.",
    "en": ", with the extension determined by the output format. Change them only if your library uses a different convention: Jellyfin recognizes the structure above without configuration."
  },
  {
    "key": "settings.previously.downloaded.files.are.not.renamed.they.are",
    "it": "I file già scaricati non vengono rinominati. Continuano a essere riconosciuti come presenti, quindi non verranno riscaricati, ma restano con il nome vecchio finché non li rinomini dal gestore file.",
    "en": "Previously downloaded files are not renamed. They are still recognized as present and will not be downloaded again, but keep their old names until you rename them in the file manager."
  },
  {
    "key": "settings.films",
    "it": "Film",
    "en": "Films"
  },
  {
    "key": "settings.folder",
    "it": "Cartella",
    "en": "Folder"
  },
  {
    "key": "settings.tv.series",
    "it": "Serie TV",
    "en": "TV series"
  },
  {
    "key": "settings.series.folder",
    "it": "Cartella serie",
    "en": "Series folder"
  },
  {
    "key": "settings.season.folder",
    "it": "Cartella stagione",
    "en": "Season folder"
  },
  {
    "key": "settings.episode.file",
    "it": "File episodio",
    "en": "Episode file"
  },
  {
    "key": "settings.film.file",
    "it": "File film",
    "en": "Film file"
  },
  {
    "key": "settings.restore.defaults",
    "it": "Ripristina predefiniti",
    "en": "Restore defaults"
  },
  {
    "key": "settings.video.conversion.after.download",
    "it": "Conversione video dopo il download",
    "en": "Video conversion after download"
  },
  {
    "key": "settings.original.mode.preserves.source.quality.conversion.is.optional",
    "it": "La modalità Originale conserva la qualità della sorgente. La conversione è facoltativa, richiede tempo e può ridurre qualità e dimensioni. Si applica ai nuovi download; audio e sottotitoli vengono conservati.",
    "en": "Original mode preserves source quality. Conversion is optional, takes time and can reduce quality and file size. It applies to new downloads; audio and subtitles are preserved."
  },
  {
    "key": "settings.original.no.re.encoding",
    "it": "Originale — senza ricodifica",
    "en": "Original — no re-encoding"
  },
  {
    "key": "settings.convert.to.h.264",
    "it": "Converti in H.264",
    "en": "Convert to H.264"
  },
  {
    "key": "settings.convert.to.h.265.hevc",
    "it": "Converti in H.265 / HEVC",
    "en": "Convert to H.265 / HEVC"
  },
  {
    "key": "settings.automatic.gpu",
    "it": "GPU automatica",
    "en": "Automatic GPU"
  },
  {
    "key": "settings.quality",
    "it": "Qualità",
    "en": "Quality"
  },
  {
    "key": "settings.high.larger.files",
    "it": "Alta — file più grandi",
    "en": "High — larger files"
  },
  {
    "key": "settings.balanced",
    "it": "Bilanciata",
    "en": "Balanced"
  },
  {
    "key": "settings.compact.higher.compression",
    "it": "Compatta — maggiore compressione",
    "en": "Compact — higher compression"
  },
  {
    "key": "settings.use.the.cpu.if.the.gpu.is.unavailable",
    "it": "Usa la CPU se la GPU non è disponibile o la conversione GPU fallisce",
    "en": "Use the CPU if the GPU is unavailable or GPU conversion fails"
  },
  {
    "key": "settings.detecting.encoders",
    "it": "Rilevamento encoder…",
    "en": "Detecting encoders…"
  },
  {
    "key": "settings.save.conversion",
    "it": "Salva conversione",
    "en": "Save conversion"
  },
  {
    "key": "settings.detect.gpu",
    "it": "Rileva GPU",
    "en": "Detect GPU"
  },
  {
    "key": "settings.concurrent.downloads",
    "it": "Download contemporanei",
    "en": "Concurrent downloads"
  },
  {
    "key": "settings.recommended.2.4.higher.values.increase.network.and",
    "it": "Suggerito: 2–4. Valori alti aumentano l'uso di rete e RAM.",
    "en": "Recommended: 2–4. Higher values increase network and RAM usage."
  },
  {
    "key": "settings.parallel.segments",
    "it": "Segmenti in parallelo",
    "en": "Parallel segments"
  },
  {
    "key": "settings.overall.panel.limit.not.per.download.if.the",
    "it": "Tetto massimo complessivo del pannello, non per singolo download. Se la fonte risponde 503 il pannello scende sotto questo valore da solo e risale quando torna a servire. Suggerito: 8–16.",
    "en": "Overall panel limit, not per download. If the source returns 503, the panel automatically lowers this value and raises it again when service recovers. Recommended: 8–16."
  },
  {
    "key": "settings.save.performance.settings",
    "it": "Salva performance",
    "en": "Save performance settings"
  },
  {
    "key": "settings.output.format",
    "it": "Formato di uscita",
    "en": "Output format"
  },
  {
    "key": "settings.choose.the.container.for.downloaded.files.and.where",
    "it": "In quale contenitore finiscono i file scaricati, e dove finiscono i sottotitoli. Il video non viene mai ricodificato: la sorgente è già H.264 con audio AAC, che entrambi i contenitori reggono così come sono, quindi cambiare questa impostazione non allunga di un secondo i download.",
    "en": "Choose the container for downloaded files and where subtitles are stored. This setting does not re-encode video: the source is already H.264 with AAC audio, supported directly by both containers, so changing it does not extend download time."
  },
  {
    "key": "settings.container",
    "it": "Contenitore",
    "en": "Container"
  },
  {
    "key": "settings.mkv.supports.all.tracks.and.is.the.default",
    "it": "MKV regge qualsiasi traccia ed è il predefinito. Scegli MP4 se guardi su dispositivi che non aprono gli MKV: parecchie smart TV non recenti, Chromecast e console.",
    "en": "MKV supports all tracks and is the default. Choose MP4 for devices that cannot open MKV files, such as many older smart TVs, Chromecast devices and consoles."
  },
  {
    "key": "settings.subtitles",
    "it": "Sottotitoli",
    "en": "Subtitles"
  },
  {
    "key": "settings.embedded.in.the.file",
    "it": "Integrati nel file",
    "en": "Embedded in the file"
  },
  {
    "key": "settings.separate.vtt.files",
    "it": "File .vtt separati",
    "en": "Separate .vtt files"
  },
  {
    "key": "settings.embedding.subtitles.in.mp4.converts.them.to",
    "it": "Integrati in un MP4 significa convertiti in",
    "en": "Embedding subtitles in MP4 converts them to"
  },
  {
    "key": "settings.losing.colors.bold.text.and.positioning.separate.files",
    "it": ", che perde colori, grassetti e posizionamento. I file separati evitano la conversione: Jellyfin li riconosce lo stesso, perché prendono il nome del video.",
    "en": ", losing colors, bold text and positioning. Separate files avoid conversion: Jellyfin still recognizes them because they share the video's name."
  },
  {
    "key": "settings.previously.downloaded.files.are.not.converted.they.keep",
    "it": "I file già scaricati non vengono convertiti: restano nel contenitore con cui sono stati creati, e continuano a contare come presenti, quindi non verranno riscaricati da soli. Se invece riscarichi un titolo di proposito, la copia nel vecchio contenitore viene sostituita, non affiancata.",
    "en": "Previously downloaded files are not converted: they keep their original container and are still counted as present, so they are not automatically downloaded again. If you deliberately download a title again, the old-container copy is replaced rather than kept alongside it."
  },
  {
    "key": "settings.save.format",
    "it": "Salva formato",
    "en": "Save format"
  },
  {
    "key": "settings.connected.to",
    "it": "Collegato a",
    "en": "Connected to"
  },
  {
    "key": "settings.update.configuration",
    "it": "Aggiorna configurazione",
    "en": "Update configuration"
  },
  {
    "key": "settings.forward.panel.notifications.to.discord.telegram.ntfy.email",
    "it": "Inoltra le notifiche del pannello a Discord, Telegram, ntfy, email e altri servizi. Un canale è una URL Apprise, ad esempio",
    "en": "Forward panel notifications to Discord, Telegram, ntfy, email and other services. A channel is an Apprise URL, for example"
  },
  {
    "key": "settings.or",
    "it": "oppure",
    "en": "or"
  },
  {
    "key": "settings.full.list.of.services.and.url.formats",
    "it": "Elenco completo dei servizi e formato delle URL",
    "en": "Full list of services and URL formats"
  },
  {
    "key": "settings.these.channels.belong.to",
    "it": "Questi canali sono",
    "en": "These channels belong to"
  },
  {
    "key": "settings.the.panel.not.individual.users",
    "it": "del pannello, non del singolo utente",
    "en": "the panel, not individual users"
  },
  {
    "key": "settings.they.receive.events.from",
    "it": ": ricevono gli eventi di",
    "en": ": they receive events from"
  },
  {
    "key": "settings.everyone",
    "it": "tutti",
    "en": "everyone"
  },
  {
    "key": "settings.including.requests.and.downloads.started.by.others.treat",
    "it": ", comprese le richieste e i download avviati da altri. Pensali come un canale di amministrazione — un webhook su un canale Discord privato, non un gruppo condiviso con chi usa il pannello. Con «Tutti gli eventi» attivo su una libreria usata da più persone il volume può essere notevole: conviene scegliere solo gli eventi che ti interessano davvero.",
    "en": ", including requests and downloads started by others. Treat them as administration channels, such as a webhook in a private Discord channel rather than a shared group. With “All events” enabled in a shared library, notification volume can be high: select only the events you need."
  },
  {
    "key": "settings.name.e.g.discord.admin",
    "it": "Nome (es. Discord admin)",
    "en": "Name (e.g. Discord admin)"
  },
  {
    "key": "settings.add",
    "it": "Aggiungi",
    "en": "Add"
  },
  {
    "key": "settings.add.channel",
    "it": "Aggiungi canale",
    "en": "Add channel"
  },
  {
    "key": "settings.refresh.the.library.after.downloading",
    "it": "Aggiorna la libreria a fine download",
    "en": "Refresh the library after downloading"
  },
  {
    "key": "settings.an.http.call.when.a.download.finishes.the",
    "it": "Una chiamata HTTP quando un download finisce. Nel corpo si possono usare",
    "en": "An HTTP call when a download finishes. The body supports"
  },
  {
    "key": "settings.leaving.the.body.empty.sends.json.containing.all",
    "it": ". Con il corpo vuoto viene inviato un JSON con tutti i campi.",
    "en": ". Leaving the body empty sends JSON containing all fields."
  },
  {
    "key": "settings.a.webhook.can.also.point.to.local.network",
    "it": "Un webhook può puntare anche a servizi della rete locale. Il pannello non restituisce mai la risposta ricevuta, solo l’esito: chi configura un hook sa se ha funzionato, non cosa ha risposto l’altro capo.",
    "en": "A webhook can also point to local network services. The panel returns only the outcome, never the response body: whoever configures a hook can tell whether it worked, but cannot read the remote response."
  },
  {
    "key": "settings.name.e.g.jellyfin",
    "it": "Nome (es. Jellyfin)",
    "en": "Name (e.g. Jellyfin)"
  },
  {
    "key": "settings.body.optional",
    "it": "Corpo, opzionale.",
    "en": "Body, optional."
  },
  {
    "key": "settings.add.webhook",
    "it": "Aggiungi webhook",
    "en": "Add webhook"
  },
  {
    "key": "settings.mcp.server",
    "it": "Server MCP",
    "en": "MCP server"
  },
  {
    "key": "settings.allows.an.ai.agent.claude.code.cursor.to",
    "it": "Permette a un agente AI (Claude Code, Cursor, …) di cercare titoli, avviare download e gestire le richieste. Il server risponde all’indirizzo del pannello, sotto",
    "en": "Allows an AI agent (Claude Code, Cursor, …) to search titles, start downloads and manage requests. The server is available at the panel address under"
  },
  {
    "key": "settings.no.extra.port.needs.to.be.opened",
    "it": ": nessuna porta in più da aprire.",
    "en": ": no extra port needs to be opened."
  },
  {
    "key": "settings.the.agent.acts.as.the.user.who.generated",
    "it": "L’agente agisce come l’utente che ha generato il token, con i suoi permessi: chi ha il token può fare tutto ciò che quell’utente può fare.",
    "en": "The agent acts as the user who generated the token, with that user's permissions: anyone with the token can do everything that user can do."
  },
  {
    "key": "settings.enable.the.mcp.server",
    "it": "Abilita il server MCP",
    "en": "Enable the MCP server"
  },
  {
    "key": "settings.copy.it.now.the.panel.stores.only.its",
    "it": "Copialo adesso: il pannello ne conserva solo l’impronta e non potrà mostrarlo di nuovo.",
    "en": "Copy it now: the panel stores only its fingerprint and cannot show it again."
  },
  {
    "key": "settings.generate.new.token",
    "it": "Genera nuovo token",
    "en": "Generate new token"
  },
  {
    "key": "settings.revoke",
    "it": "Revoca",
    "en": "Revoke"
  },
  {
    "key": "settings.client.configuration",
    "it": "Configurazione del client",
    "en": "Client configuration"
  },
  {
    "key": "settings.streamable.http.transport.with.the.token.in.the",
    "it": "Trasporto Streamable HTTP, con il token nell’header",
    "en": "Streamable HTTP transport, with the token in the header"
  },
  {
    "key": "settings.behind.a.reverse.proxy.use.the.panel.s",
    "it": ". Dietro un reverse proxy usa l’indirizzo pubblico del pannello, in HTTPS.",
    "en": ". Behind a reverse proxy, use the panel's public HTTPS address."
  },
  {
    "key": "settings.copy",
    "it": "Copia",
    "en": "Copy"
  },
  {
    "key": "settings.copy.token",
    "it": "Copia token",
    "en": "Copy token"
  },
  {
    "key": "settings.all.events",
    "it": "Tutti gli eventi",
    "en": "All events"
  },
  {
    "key": "settings.1.event",
    "it": "1 evento",
    "en": "1 event"
  },
  {
    "key": "settings.events",
    "it": "{count} eventi",
    "en": "{count} events"
  },
  {
    "key": "settings.choose.which.notifications.to.receive",
    "it": "Scegli quali notifiche ricevere",
    "en": "Choose which notifications to receive"
  },
  {
    "key": "settings.no.channels.configured",
    "it": "Nessun canale configurato.",
    "en": "No channels configured."
  },
  {
    "key": "settings.select.at.least.one.event.or.enable.all",
    "it": "Seleziona almeno un evento, oppure attiva «Tutti gli eventi».",
    "en": "Select at least one event, or enable “All events”."
  },
  {
    "key": "settings.events.updated",
    "it": "Eventi aggiornati.",
    "en": "Events updated."
  },
  {
    "key": "settings.failed.to.update.events",
    "it": "Errore aggiornamento eventi.",
    "en": "Failed to update events."
  },
  {
    "key": "settings.enter.a.name.and.url",
    "it": "Compila nome e URL.",
    "en": "Enter a name and URL."
  },
  {
    "key": "settings.saving",
    "it": "Salvataggio...",
    "en": "Saving..."
  },
  {
    "key": "settings.channel.added",
    "it": "Canale aggiunto.",
    "en": "Channel added."
  },
  {
    "key": "settings.failed.to.save",
    "it": "Errore salvataggio.",
    "en": "Failed to save."
  },
  {
    "key": "settings.channel.enabled",
    "it": "Canale attivo.",
    "en": "Channel enabled."
  },
  {
    "key": "settings.channel.disabled",
    "it": "Canale disattivato.",
    "en": "Channel disabled."
  },
  {
    "key": "settings.update.failed",
    "it": "Errore aggiornamento.",
    "en": "Update failed."
  },
  {
    "key": "settings.delete.channel",
    "it": "Eliminare il canale «{name}»?",
    "en": "Delete channel “{name}”?"
  },
  {
    "key": "settings.channel.deleted",
    "it": "Canale eliminato.",
    "en": "Channel deleted."
  },
  {
    "key": "settings.deletion.failed",
    "it": "Errore eliminazione.",
    "en": "Deletion failed."
  },
  {
    "key": "settings.sending.test.notification",
    "it": "Invio notifica di test...",
    "en": "Sending test notification..."
  },
  {
    "key": "settings.test.notification.sent",
    "it": "Notifica di test inviata.",
    "en": "Test notification sent."
  },
  {
    "key": "settings.test.notification.sent.189",
    "it": "Notifica di test inviata",
    "en": "Test notification sent"
  },
  {
    "key": "settings.sending.failed.check.the.url",
    "it": "Invio fallito: controlla la URL.",
    "en": "Sending failed: check the URL."
  },
  {
    "key": "settings.enter.the.url.and.administrator.username",
    "it": "Compila URL e utente amministratore.",
    "en": "Enter the URL and administrator username."
  },
  {
    "key": "settings.connection.failed",
    "it": "Collegamento fallito.",
    "en": "Connection failed."
  },
  {
    "key": "settings.connected.reloading",
    "it": "Collegato. Ricaricamento...",
    "en": "Connected. Reloading..."
  },
  {
    "key": "settings.network.error",
    "it": "Errore di rete.",
    "en": "Network error."
  },
  {
    "key": "settings.saved",
    "it": "Salvato.",
    "en": "Saved."
  },
  {
    "key": "settings.output.format.saved",
    "it": "Formato di uscita salvato",
    "en": "Output format saved"
  },
  {
    "key": "settings.verifying",
    "it": "Verifica in corso...",
    "en": "Verifying..."
  },
  {
    "key": "settings.hosts.saved",
    "it": "Host salvati",
    "en": "Hosts saved"
  },
  {
    "key": "settings.example",
    "it": "Esempio: {preview}",
    "en": "Example: {preview}"
  },
  {
    "key": "settings.naming.templates.saved",
    "it": "Schema dei nomi salvato",
    "en": "Naming templates saved"
  },
  {
    "key": "settings.restore.the.default.naming.templates",
    "it": "Ripristinare lo schema dei nomi predefinito?",
    "en": "Restore the default naming templates?"
  },
  {
    "key": "settings.defaults.restored.press.save.to.apply.them",
    "it": "Predefiniti ripristinati: premi Salva per applicarli.",
    "en": "Defaults restored: press Save to apply them."
  },
  {
    "key": "settings.completed",
    "it": "Completato",
    "en": "Completed"
  },
  {
    "key": "settings.failed",
    "it": "Fallito",
    "en": "Failed"
  },
  {
    "key": "settings.cancelled",
    "it": "Annullato",
    "en": "Cancelled"
  },
  {
    "key": "settings.setting.saved",
    "it": "Impostazione salvata",
    "en": "Setting saved"
  },
  {
    "key": "settings.all.outcomes",
    "it": "Tutti gli esiti",
    "en": "All outcomes"
  },
  {
    "key": "settings.no.webhooks.configured",
    "it": "Nessun webhook configurato.",
    "en": "No webhooks configured."
  },
  {
    "key": "settings.name.and.url.are.required",
    "it": "Nome e URL sono obbligatori.",
    "en": "Name and URL are required."
  },
  {
    "key": "settings.added",
    "it": "Aggiunto.",
    "en": "Added."
  },
  {
    "key": "settings.delete.this.webhook",
    "it": "Eliminare questo webhook?",
    "en": "Delete this webhook?"
  },
  {
    "key": "settings.sending.test.request",
    "it": "Invio chiamata di prova...",
    "en": "Sending test request..."
  },
  {
    "key": "settings.succeeded.http",
    "it": "Riuscito (HTTP {status}).",
    "en": "Succeeded (HTTP {status})."
  },
  {
    "key": "settings.webhook.reached",
    "it": "Webhook raggiunto",
    "en": "Webhook reached"
  },
  {
    "key": "settings.failed.http",
    "it": "Fallito (HTTP {status}).",
    "en": "Failed (HTTP {status})."
  },
  {
    "key": "settings.no.response",
    "it": "Nessuna risposta.",
    "en": "No response."
  },
  {
    "key": "settings.the.interval.must.be.between.1.and.1440",
    "it": "Intervallo tra 1 e 1440 minuti.",
    "en": "The interval must be between 1 and 1440 minutes."
  },
  {
    "key": "settings.automatic.application.adopts.the.discovered.domain.without.asking",
    "it": "Con l'applicazione automatica il pannello adotta il dominio trovato senza chiedere. Verranno accettati solo domini verificati e con un nome riconosciuto. Continuare?",
    "en": "Automatic application adopts the discovered domain without asking. Only verified domains with a recognized name will be accepted. Continue?"
  },
  {
    "key": "settings.settings.saved",
    "it": "Impostazioni salvate",
    "en": "Settings saved"
  },
  {
    "key": "settings.checking",
    "it": "Controllo in corso...",
    "en": "Checking..."
  },
  {
    "key": "settings.check.failed",
    "it": "Controllo fallito.",
    "en": "Check failed."
  },
  {
    "key": "settings.applied",
    "it": "Applicato {domain}.",
    "en": "Applied {domain}."
  },
  {
    "key": "settings.found.awaiting.application",
    "it": "Trovato {domain}: da applicare.",
    "en": "Found {domain}: awaiting application."
  },
  {
    "key": "settings.the.current.domain.is.responding",
    "it": "Il dominio attuale risponde.",
    "en": "The current domain is responding."
  },
  {
    "key": "settings.no.suitable.domain.rejected",
    "it": "Nessun dominio adottabile. Scartati: {rejected}",
    "en": "No suitable domain. Rejected: {rejected}"
  },
  {
    "key": "settings.no.domain.found",
    "it": "Nessun dominio trovato.",
    "en": "No domain found."
  },
  {
    "key": "settings.invalid.values",
    "it": "Valori non validi.",
    "en": "Invalid values."
  },
  {
    "key": "settings.performance.settings.saved",
    "it": "Performance salvate",
    "en": "Performance settings saved"
  },
  {
    "key": "settings.enter.a.domain",
    "it": "Inserisci un domain.",
    "en": "Enter a domain."
  },
  {
    "key": "settings.ok.version",
    "it": "OK — versione {version}",
    "en": "OK — version {version}"
  },
  {
    "key": "settings.domain.saved",
    "it": "Domain salvato",
    "en": "Domain saved"
  },
  {
    "key": "settings.network.error.233",
    "it": "Errore di rete",
    "en": "Network error"
  },
  {
    "key": "settings.no.libraries",
    "it": "Nessuna libreria.",
    "en": "No libraries."
  },
  {
    "key": "settings.type",
    "it": "Tipo...",
    "en": "Type..."
  },
  {
    "key": "settings.libraries.saved",
    "it": "Librerie salvate",
    "en": "Libraries saved"
  },
  {
    "key": "settings.no.token.generate.one.to.allow.an.agent",
    "it": "Nessun token: genera un token perché un agente possa collegarsi.",
    "en": "No token: generate one to allow an agent to connect."
  },
  {
    "key": "settings.the.token.is.no.longer.valid.its.owner",
    "it": "Il token non è più valido: chi l’ha generato non è più un utente attivo. Generane uno nuovo.",
    "en": "The token is no longer valid: its owner is no longer an active user. Generate a new token."
  },
  {
    "key": "settings.active.token.generated.by.the.agent.uses.their",
    "it": "Token attivo, generato da {owner}: l’agente agisce con i suoi permessi.",
    "en": "Active token generated by {owner}: the agent uses their permissions."
  },
  {
    "key": "settings.failed.to.load",
    "it": "Errore nel caricamento.",
    "en": "Failed to load."
  },
  {
    "key": "settings.generate.a.new.token.the.current.one.will",
    "it": "Generare un nuovo token? Quello attuale smette subito di funzionare: gli agenti che lo usano vanno riconfigurati.",
    "en": "Generate a new token? The current one will stop working immediately: agents using it must be reconfigured."
  },
  {
    "key": "settings.failed.to.generate.the.token",
    "it": "Errore nella generazione del token.",
    "en": "Failed to generate the token."
  },
  {
    "key": "settings.revoke.the.token.no.agent.will.be.able",
    "it": "Revocare il token? Nessun agente potrà collegarsi finché non ne generi uno nuovo.",
    "en": "Revoke the token? No agent will be able to connect until you generate a new one."
  },
  {
    "key": "settings.token.revoked",
    "it": "Token revocato",
    "en": "Token revoked"
  },
  {
    "key": "settings.failed.to.revoke.the.token",
    "it": "Errore nella revoca.",
    "en": "Failed to revoke the token."
  },
  {
    "key": "settings.copied",
    "it": "{item} copiato",
    "en": "{item} copied"
  },
  {
    "key": "settings.unable.to.copy.select.it.manually",
    "it": "Impossibile copiare: selezionalo a mano",
    "en": "Unable to copy: select it manually"
  },
  {
    "key": "settings.configuration",
    "it": "Configurazione",
    "en": "Configuration"
  },
  {
    "key": "settings.folder.saved.for.new.downloads",
    "it": "Cartella salvata per i nuovi download.",
    "en": "Folder saved for new downloads."
  },
  {
    "key": "settings.no.events.recorded",
    "it": "Nessun evento registrato.",
    "en": "No events recorded."
  },
  {
    "key": "settings.select.a.folder.in.the.windows.dialog",
    "it": "Seleziona una cartella nella finestra di Windows.",
    "en": "Select a folder in the Windows dialog."
  },
  {
    "key": "settings.folder.selected.press.save.folder.to.apply.it",
    "it": "Cartella selezionata. Premi Salva cartella per applicarla.",
    "en": "Folder selected. Press Save folder to apply it."
  },
  {
    "key": "settings.selection.cancelled",
    "it": "Selezione annullata.",
    "en": "Selection cancelled."
  },
  {
    "key": "settings.testing.encoders",
    "it": "Prova degli encoder in corso…",
    "en": "Testing encoders…"
  },
  {
    "key": "settings.available.verified",
    "it": "disponibile (verificato)",
    "en": "available (verified)"
  },
  {
    "key": "settings.unavailable",
    "it": "non disponibile",
    "en": "unavailable"
  },
  {
    "key": "settings.detection.failed",
    "it": "Rilevamento non riuscito",
    "en": "Detection failed"
  },
  {
    "key": "settings.verifying.and.saving",
    "it": "Verifica e salvataggio…",
    "en": "Verifying and saving…"
  },
  {
    "key": "settings.saved.applies.to.new.downloads",
    "it": "Salvato. Si applica ai nuovi download.",
    "en": "Saved. Applies to new downloads."
  }
];
  const extraCatalog = {
    'softether.title': ['SoftEther VPN (opzionale)', 'SoftEther VPN (optional)'],
    'softether.manual': ['Apri il Client Manager installato su questo PC per gestire manualmente la VPN. Il pannello non avvia servizi, driver, profili o connessioni. Dopo aver gestito la connessione in SoftEther, puoi riprovare manualmente l’operazione bloccata.', 'Open the Client Manager installed on this PC to manage the VPN manually. The panel does not start services, drivers, profiles or connections. After managing the connection in SoftEther, you can manually retry the blocked operation.'],
    'softether.open': ['Apri VPN', 'Open VPN'],
    'softether.openManager': ['Apri gestore VPN', 'Open VPN manager'],
    'softether.showManager': ['Mostra gestore VPN', 'Show VPN manager'],
    'softether.closeManager': ['Chiudi gestore VPN', 'Close VPN manager'],
    'softether.hideManager': ['Nascondi nella tray', 'Hide to tray'],
    'settings.hls.ytdlp.label': ['Scarica i flussi HLS con yt-dlp', 'Download HLS streams with yt-dlp'],
    'settings.hls.ytdlp.help': ['Usa yt-dlp.exe al posto del downloader interno per i segmenti dei flussi. Stesso numero di connessioni del profilo sorgente. Se yt-dlp fallisce, quel flusso viene riscaricato con il downloader interno.', 'Uses yt-dlp.exe instead of the built-in downloader for stream segments, with the same number of connections as the source profile. If yt-dlp fails, that stream is downloaded again with the built-in downloader.'],
    'settings.hls.aria2.label': ['Pre-scarica i segmenti HLS con aria2c (sperimentale)', 'Pre-download HLS segments with aria2c (experimental)'],
    'settings.hls.aria2.help': ['Usa aria2c, se presente nel PATH, per scaricare in anticipo i segmenti che mancano; il downloader interno completa il resto e gestisce ritentativi e pause. Si ferma subito a un 429 o 503.', 'Uses aria2c, when it is on the PATH, to download the missing segments in advance; the built-in downloader completes the rest and handles retries and pauses. It stops at once on a 429 or 503.'],
    'softether.hideManagerTitle': ['Riporta il gestore nella tray. Il programma resta in esecuzione.', 'Send the manager back to the tray. The program keeps running.'],
    'softether.hidden': ['Gestore VPN riportato nella tray.', 'VPN manager sent back to the tray.'],
    'softether.notVisible': ['Il gestore VPN non è visibile: è già nella tray.', 'The VPN manager is not visible: it is already in the tray.'],
    'softether.closeHint': ['Chiude solo la finestra del gestore SoftEther. Una connessione VPN attiva resta attiva.', 'Closes only the SoftEther manager window. An active VPN connection stays up.'],
    'softether.openSequence': ['Se SoftEther è stato chiuso completamente, premi prima Ricontrolla e poi Apri VPN.', 'If SoftEther was completely closed, select Check again first, then Open VPN.'],
    'softether.install': ['Installa VPN Gate', 'Install VPN Gate'],
    'softether.startingInstall': ['Avvio dell’installer SoftEther… Conferma l’installazione nella finestra di Windows.', 'Starting the SoftEther installer… Confirm installation in the Windows dialog.'],
    'softether.installStarted': ['Installer SoftEther avviato. Completa l’installazione e premi Ricontrolla.', 'SoftEther installer started. Complete the installation and select Check again.'],
    'softether.installQueued': ['Preparazione download VPN Gate…', 'Preparing the VPN Gate download…'],
    'softether.installProgress': ['Download VPN Gate: {percent}%', 'VPN Gate download: {percent}%'],
    'softether.extracting': ['Estrazione del pacchetto VPN Gate…', 'Extracting the VPN Gate package…'],
    'softether.startingInstaller': ['Avvio dell’installer VPN Gate…', 'Starting the VPN Gate installer…'],
    'softether.installComplete': ['Installer avviato. Completa l’installazione nella finestra di Windows.', 'Installer started. Complete the installation in the Windows dialog.'],
    'softether.installerMissing': ['Installer SoftEther incluso non trovato.', 'Bundled SoftEther installer not found.'],
    'softether.installFailed': ['Impossibile avviare l’installer SoftEther.', 'Unable to start the SoftEther installer.'],
    'softether.bundledHint': ['Scarica il pacchetto ufficiale VPN Gate quando necessario.', 'Download the official VPN Gate package when needed.'],
    'softether.blockNotice': ['La sorgente ha bloccato le richieste da questo IP. Puoi cambiare IP usando la VPN: apri il gestore VPN e scegli un profilo.', 'The source has blocked requests from this IP. You can change IP using the VPN: open the VPN manager and choose a profile.'],
    'softether.checkPublicIp': ['Controlla IP pubblico', 'Check public IP'],
    'softether.checkingPublicIp': ['Lettura dell’IP pubblico…', 'Reading the public IP…'],
    'softether.remoteHint': ['Questo pulsante scarica l’ultima release ufficiale da GitHub.', 'This button downloads the latest official release from GitHub.'],
    'softether.vpngate': ['Mostra server VPN Gate', 'Show VPN Gate servers'],
    'softether.vpngateHide': ['Nascondi server VPN Gate', 'Hide VPN Gate servers'],
    'settings.images.refresh': ['Aggiorna locandine', 'Refresh posters'],
    'engines.title': ['Motori', 'Engines'],
    'engines.hint': ['Motori esterni usati da download e conversione. Si aggiornano solo su tua richiesta, con verifica SHA-256.', 'External engines used by downloads and conversion. They are updated only on your request, verified with SHA-256.'],
    'engines.refresh': ['Ricontrolla', 'Check again'],
    'settings.download.folder.tab': ['Cartella download', 'Download folder'],
    'engines.update.all':['Aggiorna motori', 'Update engines'],
    'engines.update.hint': ['Chiede conferma per ogni motore da aggiornare. Download da GitHub verificato con SHA-256.', 'Asks for confirmation for each engine to update. GitHub downloads verified with SHA-256.'],
    'engines.update.running': ['Aggiornamento {engine} in corso…', 'Updating {engine}…'],
    'engines.checking': ['Controllo dei motori…', 'Checking engines…'],
    'engines.state.missing': ['Non installato', 'Not installed'],
    'engines.state.update': ['Aggiornamento {latest} disponibile', 'Update {latest} available'],
    'engines.state.current': ['Aggiornato ({installed})', 'Up to date ({installed})'],
    'engines.state.ok': ['Installato', 'Installed'],
    'engines.state.error': ['Controllo non riuscito', 'Check failed'],
    'engines.state.gap': ['Encoder {backends} della scheda non disponibile in FFmpeg', 'The {backends} encoder for your graphics card is not available in FFmpeg'],
    'engines.action.install': ['Installa', 'Install'],
    'engines.action.update': ['Aggiorna', 'Update'],
    'engines.banner.update': ['{name} {latest} disponibile.', '{name} {latest} available.'],
    'engines.banner.gap': ['FFmpeg non ha l’encoder {backends} della tua scheda.', 'FFmpeg lacks the {backends} encoder for your graphics card.'],
    'engines.banner.where': ['Aggiorna da Impostazioni > Download, sezione Motori.', 'Update from Settings > Download, Engines section.'],
    'engines.banner.open': ['Apri Motori', 'Open Engines'],
    'engines.banner.dismiss': ['Ignora', 'Dismiss'],
    'wizard.title': ['Configurazione guidata', 'Setup guide'],
    'wizard.skip': ['Salta', 'Skip'],
    'wizard.next': ['Avanti', 'Next'],
    'wizard.back': ['Indietro', 'Back'],
    'wizard.finish': ['Fine', 'Finish'],
    'wizard.reopen': ['Configurazione guidata', 'Setup guide'],
    'wizard.reopen.hint': ['Riapre le domande iniziali su cartella, conversione, analisi, profilo e motori.', 'Reopens the first questions: folder, conversion, analysis, profile and engines.'],
    'wizard.welcome.title': ['Benvenuto', 'Welcome'],
    'wizard.welcome.text': ['Cinque domande brevi per preparare il portale. Ogni risposta ha già un valore consigliato: puoi lasciarlo così e cambiarlo in seguito da Impostazioni.', 'Five short questions to set up the portal. Every answer has a recommended value: keep it or change it later in Settings.'],
    'wizard.folder.title': ['Cartella dei download', 'Download folder'],
    'wizard.folder.text': ['Qui finiscono i file completati. Puoi lasciare quella proposta.', 'Completed files end up here. You can keep the suggested folder.'],
    'wizard.folder.browse': ['Sfoglia', 'Browse'],
    'wizard.conversion.title': ['Conversione video', 'Video conversion'],
    'wizard.conversion.text': ['Senza conversione il video resta com’è, più veloce e senza perdita. Con la conversione il file diventa più piccolo, ma richiede più tempo.', 'Without conversion the video stays as it is: faster and lossless. With conversion the file gets smaller, but takes longer.'],
    'wizard.conversion.label': ['Formato', 'Format'],
    'wizard.conversion.copy': ['Originale (senza riconversione)', 'Original (no re-encoding)'],
    'wizard.conversion.hevc': ['Compatibile (H.265, MP4)', 'Compatible (H.265, MP4)'],
    'wizard.subtitles.label': ['Sottotitoli', 'Subtitles'],
    'wizard.subtitles.embed': ['Dentro il video (consigliato)', 'Inside the video (recommended)'],
    'wizard.subtitles.external': ['File separati (.vtt)', 'Separate files (.vtt)'],
    'wizard.summary.subtitles': ['Sottotitoli', 'Subtitles'],
    'wizard.quality.label': ['Qualità', 'Quality'],
    'wizard.quality.high': ['Alta', 'High'],
    'wizard.quality.balanced': ['Bilanciata', 'Balanced'],
    'wizard.quality.compact': ['Compatta', 'Compact'],
    'wizard.hardware.title': ['Analisi del computer', 'Computer check'],
    'wizard.hardware.text': ['Controlla processore, memoria e scheda video, e propone quanti download in parallelo usare. Non contatta il sito.', 'Checks processor, memory and graphics card, and suggests how many downloads to run in parallel. It does not contact the site.'],
    'wizard.hardware.run': ['Analizza il computer', 'Check the computer'],
    'wizard.hardware.idle': ['Non ancora analizzato.', 'Not checked yet.'],
    'wizard.hardware.running': ['Analisi in corso…', 'Checking…'],
    'wizard.hardware.result': ['Profilo proposto: {profile}. Già applicato.', 'Suggested profile: {profile}. Already applied.'],
    'wizard.profile.title': ['Profilo di richiesta al sito', 'Request profile for the site'],
    'wizard.profile.text': ['Decide quante richieste fa il portale al sito. Conservativo è più prudente; Bilanciato è più veloce. Il profilo Libero si attiva da Impostazioni, con consenso esplicito.', 'Sets how many requests the portal makes to the site. Conservative is more cautious; Balanced is faster. The Free profile is enabled from Settings, with explicit consent.'],
    'wizard.profile.conservative': ['Conservativo (consigliato)', 'Conservative (recommended)'],
    'wizard.profile.balanced': ['Bilanciato', 'Balanced'],
    'wizard.engines.title': ['Motori esterni', 'External engines'],
    'wizard.engines.text': ['yt-dlp, aria2c e FFmpeg vengono controllati e aggiornati solo su tua richiesta, dalla sezione Motori.', 'yt-dlp, aria2c and FFmpeg are checked and updated only when you ask, from the Engines section.'],
    'wizard.engines.open': ['Apri Motori', 'Open Engines'],
    'wizard.summary.title': ['Riepilogo', 'Summary'],
    'wizard.summary.text': ['Questi valori restano modificabili da Impostazioni.', 'You can change these values later in Settings.'],
    'wizard.summary.folder': ['Cartella', 'Folder'],
    'wizard.summary.conversion': ['Conversione', 'Conversion'],
    'wizard.summary.profile': ['Profilo', 'Profile'],
    'settings.images.cleared': ['Locandine svuotate dalla cache ({count}). Ricarico la pagina…', 'Poster cache cleared ({count}). Reloading the page…'],
    'softether.vpngateChecking': ['Caricamento server VPN Gate…', 'Loading VPN Gate servers…'],
    'softether.vpngateEmpty': ['Nessun server VPN Gate disponibile.', 'No VPN Gate servers available.'],
    'softether.vpngateNotice': ['Server pubblici di terze parti: verifica il gestore prima dell’uso.', 'Public third-party servers: verify the operator before use.'],
    'softether.vpngateCreate': ['Crea profilo', 'Create profile'],
    'softether.vpngateCreated': ['Profilo VPN Gate creato e connesso.', 'VPN Gate profile created and connected.'],
    'softether.createdNotConnected': ['Profilo «{name}» creato ma non ancora connesso. Premi Connetti per provarlo.', 'Profile “{name}” created but not connected yet. Select Connect to try it.'],
    'softether.serverUnreachable': ['Il server non risponde più sulla porta VPN: profilo non creato.', 'The server no longer answers on the VPN port: profile not created.'],
    'softether.reachablePort': ['Porta aperta (VPN non verificata)', 'Port open (VPN not verified)'],
    'softether.serverRegistered': ['Registrato', 'Registered'],
    'softether.profilesTitle': ['Profili registrati', 'Registered profiles'],
    'softether.serversTitle': ['Server pubblici VPN Gate', 'Public VPN Gate servers'],
    'softether.profileConnected': ['Connesso', 'Connected'],
    'softether.profileOffline': ['Registrato, non connesso', 'Registered, not connected'],
    'softether.profileStateUnknown': ['Stato sconosciuto', 'Unknown state'],
    'softether.profileNoHost': ['server non indicato', 'server not set'],
    'softether.profilePing': ['{ms} ms', '{ms} ms'],
    'softether.sessions': ['{count} sessioni', '{count} sessions'],
    'softether.profileConnect': ['Connetti', 'Connect'],
    'softether.profileDisconnect': ['Disconnetti', 'Disconnect'],
    'softether.profileDelete': ['Elimina', 'Delete'],
    'softether.profileDeleteHint': ['Disponibile solo per un profilo non connesso.', 'Available only for a profile that is not connected.'],
    'softether.profileDeleteConfirm': ['Conferma eliminazione', 'Confirm deletion'],
    'softether.profileDeleteAsk': ['Premi di nuovo per eliminare il profilo «{name}».', 'Select again to delete the profile “{name}”.'],
    'softether.profileDeleted': ['Profilo «{name}» eliminato.', 'Profile “{name}” deleted.'],
    'softether.profileConnecting': ['Connessione in corso…', 'Connecting…'],
    'softether.profileDisconnecting': ['Disconnessione in corso…', 'Disconnecting…'],
    'softether.profileConnectedIp': ['Connesso. Aggiornamento IP in corso…', 'Connected. Refreshing IP…'],
    'softether.profileConnectUnconfirmed': ['Connessione non confermata.', 'Connection not confirmed.'],
    'softether.profileDisconnected': ['Disconnesso.', 'Disconnected.'],
    'softether.publicIp': ['IP pubblico', 'Public IP'],
    'softether.ipChanged': ['originale: {original} · uscita VPN rilevata', 'original: {original} · VPN exit detected'],
    'softether.ipUnchanged': ['nessuna variazione rilevata', 'no change detected'],
    'softether.invalidServer': ['Server VPN non valido.', 'Invalid VPN server.'],
    'softether.invalidProfileName': ['Nome profilo non valido.', 'Invalid profile name.'],
    'softether.profileFailed': ['Impossibile creare il profilo VPN Gate.', 'Unable to create the VPN Gate profile.'],
    'softether.refresh': ['Ricontrolla', 'Check again'],
    'softether.checkUpdates': ['Controlla aggiornamenti VPN', 'Check VPN updates'],
    'softether.checkingUpdates': ['Controllo aggiornamenti SoftEther…', 'Checking SoftEther updates…'],
    'softether.updateAvailable': ['È disponibile SoftEther VPN Client v{version}. Apri la pagina ufficiale per scaricarlo.', 'SoftEther VPN Client v{version} is available. Open the official page to download it.'],
    'softether.updateUnavailable': ['Nessun aggiornamento SoftEther verificabile al momento.', 'No verifiable SoftEther update is available at the moment.'],
    'softether.upToDate': ['SoftEther VPN Client è già aggiornato.', 'SoftEther VPN Client is already up to date.'],
    'softether.downloadUpdate': ['Scarica e installa aggiornamento', 'Download and install update'],
    'softether.startingDownload': ['Download dell’installer SoftEther in corso…', 'Downloading the SoftEther installer…'],
    'softether.downloadStarted': ['Installer scaricato e avviato. Completa l’installazione nella finestra di Windows.', 'Installer downloaded and started. Complete the installation in the Windows dialog.'],
    'softether.downloadFailed': ['Download dell’installer SoftEther non riuscito.', 'SoftEther installer download failed.'],
    'softether.invalidAsset': ['Asset SoftEther non valido.', 'Invalid SoftEther asset.'],
    'softether.blockDetected': ['La sorgente ha bloccato le richieste da questo IP. Puoi cambiare IP con la VPN dalle Impostazioni.', 'The source has blocked requests from this IP. You can change IP with the VPN from Settings.'],
    'softether.openSettings': ['Apri Impostazioni', 'Open Settings'],
    'softether.checking': ['Verifica del Client Manager…', 'Checking for Client Manager…'],
    'softether.ready': ['Client Manager disponibile su questo PC.', 'Client Manager is available on this PC.'],
    'softether.missing': ['Client Manager non trovato nelle cartelle Program Files. Installa il client ufficiale, poi premi Ricontrolla.', 'Client Manager was not found in Program Files. Install the official client, then select Check again.'],
    'softether.unsupported': ['Il Client Manager è disponibile solo su Windows.', 'Client Manager is only available on Windows.'],
    'softether.opened': ['Avvio del Client Manager richiesto. Scegli e gestisci la connessione nella sua finestra.', 'Client Manager launch requested. Choose and manage the connection in its window.'],
    'softether.localOnly': ['Apri le Impostazioni dal pannello locale (localhost o 127.0.0.1) e premi Ricontrolla.', 'Open Settings from the local panel (localhost or 127.0.0.1) and select Check again.'],
    'softether.detectionFailed': ['Impossibile verificare l’installazione di SoftEther.', 'Unable to check the SoftEther installation.'],
    'softether.openFailed': ['Impossibile aprire il Client Manager. Premi Ricontrolla e poi riprova con Apri VPN.', 'Unable to open Client Manager. Select Check again, then try Open VPN again.'],
    'softether.noParameters': ['La richiesta non può contenere percorsi o parametri.', 'The request cannot contain paths or parameters.'],
    'softether.denied': ['Non hai il permesso di aprire SoftEther dalle Impostazioni.', 'You do not have permission to open SoftEther from Settings.'],
    'softether.authentication': ['Accedi al pannello per usare questa funzione.', 'Sign in to the panel to use this feature.'],
    'softether.requestFailed': ['Impossibile contattare il pannello. Premi Ricontrolla per riprovare.', 'Unable to reach the panel. Select Check again to retry.'],
    'softether.wizard.checking': ['1. Verifica installazione VPN…', '1. Checking VPN installation…'],
    'softether.wizard.install': ['1. SoftEther non installato. Premi “Installa VPN Gate”.', '1. SoftEther is not installed. Select “Install VPN Gate”.'],
    'softether.wizard.recheck': ['2. Completa l’installer Windows, poi premi “Ricontrolla”.', '2. Complete the Windows installer, then select “Check again”.'],
    'softether.wizard.list': ['2. Client rilevato. Premi “Mostra server VPN Gate” per aggiornare la lista.', '2. Client detected. Select “Show VPN Gate servers” to refresh the list.'],
    'softether.wizard.profile': ['3. Scegli un server e premi “Crea profilo”. Poi premi “Connetti”.', '3. Choose a server and select “Create profile”. Then select “Connect”.'],
    'softether.wizard.connected': ['4. Connessione avviata. Verifica il nuovo IP pubblico.', '4. Connection started. Check the new public IP.'],
    'settings.encoder.status': ['{label} · {codec}: {status}', '{label} · {codec}: {status}'],
    'settings.notification.created': ['Nuova richiesta', 'New request'],
    'settings.notification.joined': ['Richiesta già presente', 'Request already exists'],
    'settings.notification.approved': ['Richiesta approvata', 'Request approved'],
    'settings.notification.denied': ['Richiesta rifiutata', 'Request denied'],
    'settings.notification.downloading': ['Richiesta in download', 'Request downloading'],
    'settings.notification.completed': ['Richiesta completata', 'Request completed'],
    'settings.notification.failed': ['Richiesta fallita', 'Request failed'],
    'settings.notification.attention': ['Richiesta da verificare', 'Request needs attention'],
    'settings.notification.available': ['Già in libreria', 'Already in library'],
    'settings.notification.downloadCompleted': ['Download completato', 'Download completed'],
    'settings.notification.downloadFailed': ['Download fallito', 'Download failed'],
    'settings.notification.batchCompleted': ['Stagione o serie completata', 'Season or series completed'],
    'settings.notification.batchFailed': ['Stagione o serie fallita', 'Season or series failed'],
    'settings.notification.domainFound': ['Nuovo dominio trovato', 'New domain found'],
    'settings.notification.domainApplied': ['Dominio aggiornato', 'Domain updated'],
    'settings.notification.hookFailed': ['Hook fallito', 'Hook failed'],
    'settings.notification.requests': ['Richieste', 'Requests'],
    'settings.notification.directDownloads': ['Download diretti', 'Direct downloads'],
    'settings.folderUnavailable': ['Cartella download non utilizzabile: {reason}', 'Download folder cannot be used: {reason}'],
    'settings.windowsOnly': ['La scelta cartella nativa è disponibile solo su Windows.', 'The native folder picker is available only on Windows.'],
    'settings.domainEmpty': ['Il dominio non può essere vuoto', 'Domain cannot be empty'],
    'settings.genericError': ['Errore', 'Error'],
    'settings.backend.validation': ['Valore non valido: {reason}', 'Invalid value: {reason}'],
    'settings.backend.absolutePath': ['Indica un percorso assoluto per la cartella download.', 'Enter an absolute path for the download folder.'],
    'settings.backend.unknownSlot': ['Sezione sconosciuta: {slot}', 'Unknown section: {slot}'],
    'settings.backend.emptyTemplate': ['Il modello non può essere vuoto', 'The template cannot be empty'],
    'settings.backend.pathTemplate': ['Il modello non può contenere / o \\: è un solo nome, non un percorso', 'The template cannot contain / or \\: it is a single name, not a path'],
    'settings.backend.dotsTemplate': ['Il modello non può contenere ..', 'The template cannot contain ..'],
    'settings.backend.dotEdges': ['Il modello non può iniziare o finire con un punto', 'The template cannot start or end with a dot'],
    'settings.backend.brackets': ['Parentesi quadre non bilanciate', 'Unbalanced square brackets'],
    'settings.backend.nestedGroups': ['I gruppi opzionali non possono essere annidati', 'Optional groups cannot be nested'],
    'settings.backend.invalidTokens': ['Segnaposto non validi qui: {tokens}. Disponibili: {available}', 'Invalid placeholders here: {tokens}. Available: {available}'],
    'settings.backend.emptyPreview': ['Con valori di esempio il modello produce un nome vuoto', 'The template produces an empty name with example values'],
    'settings.backend.invalidFilename': ['Il modello contiene caratteri non ammessi in un nome di file', 'The template contains characters that are not allowed in a file name'],
    'settings.backend.channelRequired': ['Nome e URL sono obbligatori', 'Name and URL are required'],
    'settings.backend.appriseUrl': ['URL Apprise non riconosciuta', 'Unrecognized Apprise URL'],
    'settings.backend.channelMissing': ['Canale non trovato', 'Channel not found'],
    'settings.backend.hookMissing': ['Hook non trovato', 'Hook not found'],
    'settings.backend.hookScheme': ["L'URL deve iniziare con http:// o https://", 'The URL must start with http:// or https://'],
    'settings.backend.unknownEvent': ['Evento sconosciuto: {events}', 'Unknown event: {events}'],
    'settings.backend.method': ['Metodo non ammesso: {methods}', 'Method not allowed: {methods}'],
    'settings.backend.events': ['Eventi non validi: {events}. Ammessi: {allowed}', 'Invalid events: {events}. Allowed: {allowed}'],
    'settings.backend.domainLevel': ['non è un dominio di secondo livello', 'not a second-level domain'],
    'settings.backend.domainName': ['nome «{name}» non riconosciuto', 'unrecognized name “{name}”'],
    'settings.backend.domainAddress': ['risolve a un indirizzo non pubblico', 'resolves to a non-public address'],
    'settings.backend.domainUrl': ['Usa un URL HTTP o HTTPS', 'Use an HTTP or HTTPS URL'],
    'settings.backend.validDomain': ['Inserisci un dominio valido o un URL HTTP(S)', 'Enter a valid domain or HTTP(S) URL'],
    // ── Interface strings formerly hardcoded in templates and page scripts ──
    'ui.apply': ['Applica', 'Apply'],
    'ui.move': ['Sposta', 'Move'],
    'ui.deselect': ['Deseleziona', 'Deselect'],
    'ui.language': ['Lingua', 'Language'],
    'ui.panelVersion': ['Versione del pannello', 'Panel version'],
    'ui.scroll.nav': ['Scorrimento rapido pagina', 'Quick page scrolling'],
    'ui.scroll.top': ['Torna in alto', 'Back to top'],
    'ui.scroll.bottom': ['Vai in fondo', 'Go to bottom'],
    'ui.update.available': ['Aggiornamento disponibile', 'Update available'],
    'ui.update.newVersion': ['Nuova versione disponibile', 'New version available'],
    'ui.update.checkManually': ['Controlla manualmente gli aggiornamenti', 'Check for updates manually'],
    'ui.update.openRelease': ['Apri release', 'Open release'],
    'ui.update.portable': ['Aggiorna portable', 'Update portable'],
    'ui.notif.markRead': ['Segna lette', 'Mark as read'],
    'ui.notif.deleteAll': ['Elimina tutte', 'Delete all'],
    'ui.notif.confirmClearAll': ['Eliminare tutte le notifiche?', 'Delete all notifications?'],
    'ui.core.unreachable': ['Pannello non raggiungibile: ricarica la pagina.', 'Panel unreachable: reload the page.'],
    'ui.domain.confirmDismiss': ['Ignorare il dominio trovato? Il pannello resta sul dominio attuale.', 'Ignore the domain found? The panel stays on the current domain.'],
    'ui.tools.missing': ['Manca {names}. Dalle Impostazioni, sezione Download, puoi controllarlo e installarlo.', 'Missing: {names}. You can check and install it from Settings, Download section.'],
    'ui.tools.ytdlp': ['yt-dlp (download RaiPlay)', 'yt-dlp (RaiPlay downloads)'],
    'ui.tools.ffmpeg': ['FFmpeg (conversione e unione)', 'FFmpeg (conversion and merging)'],
    'ui.tools.and': [' e ', ' and '],
    'ui.disk.freeOf': ['{free} liberi di {total}', '{free} free of {total}'],
    'ui.player.system': ['Player di sistema', 'System player'],
    'ui.player.openSystem': ['Apri con il player di sistema', 'Open with the system player'],
    // Files
    'ui.files.subtitle': ['La libreria come la vede Jellyfin. Trascina una riga su una cartella per spostarla; i nomi seguono i template in Impostazioni → Nomi.', 'The library as Jellyfin sees it. Drag a row onto a folder to move it; names follow the templates in Settings → Naming.'],
    'ui.files.diskFree': ['Spazio libero', 'Free space'],
    'ui.files.searchPlaceholder': ['Cerca file...', 'Search files...'],
    'ui.files.clearSearch': ['Cancella ricerca', 'Clear search'],
    'ui.files.dragToMove': ['Trascina per spostare', 'Drag to move'],
    'ui.files.noResults': ['Nessun risultato per {query}', 'No results for {query}'],
    'ui.files.resultCount': ['{count} risultati per "{query}"', '{count} results for "{query}"'],
    'ui.files.resultCount.one': ['{count} risultato per "{query}"', '{count} result for "{query}"'],
    'ui.files.play': ['Riproduci', 'Play'],
    'ui.files.moveError': ['Errore spostamento', 'Move failed'],
    'ui.files.renameError': ['Errore rinomina', 'Rename failed'],
    'ui.files.deleteError': ['Errore eliminazione', 'Delete failed'],
    'ui.files.openedSystemPlayer': ['Aperto con il player di sistema', 'Opened with the system player'],
    'ui.files.systemPlayerFallback': ['Player di sistema non disponibile: apertura nel browser', 'System player unavailable: opening in the browser'],
    'ui.files.systemPlayerError': ['Impossibile aprire il player di sistema', 'Could not open the system player'],
    'ui.files.audioTracks': ['Audio: {tracks}', 'Audio: {tracks}'],
    'ui.files.noTrackDetected': ['nessuna traccia rilevata', 'no track detected'],
    'ui.files.subtitleTracks': ['Sottotitoli: {tracks}. Attivali dal menu CC del player.', 'Subtitles: {tracks}. Turn them on from the player’s CC menu.'],
    'ui.files.noEmbeddedTracks': ['Nessuna traccia audio o sottotitolo incorporato rilevato.', 'No embedded audio track or subtitle detected.'],
    'ui.files.tracksUnavailable': ['Lingue e sottotitoli non rilevabili: ffprobe non disponibile o file non indicizzato.', 'Languages and subtitles cannot be detected: ffprobe unavailable or file not indexed.'],
    'ui.files.diskTotal': ['di {total}', 'of {total}'],
    'ui.files.diskFullest': [' · volume più pieno di {count}', ' · fullest of {count} volumes'],
    'ui.files.diskUsed': ['{pct}% occupato — {paths}', '{pct}% used — {paths}'],
    // My requests / request queue
    'ui.mine.subtitle': ['Cosa hai chiesto e a che punto è. Una richiesta si può ritirare finché non è stata risolta.', 'What you asked for and where it stands. A request can be withdrawn until it has been resolved.'],
    'ui.mine.closed': ['Concluse', 'Closed'],
    'ui.mine.cancelSelected': ['Annulla selezionate', 'Cancel selected'],
    'ui.req.episodesRequested': ['{count} episodi richiesti', '{count} episodes requested'],
    'ui.req.episodesRequested.one': ['{count} episodi richiesti', '{count} episode requested'],
    'ui.req.approvedPartial': ['{ok}/{total} approvate, {failed} fallite', '{ok}/{total} approved, {failed} failed'],
    'ui.req.approvedCount': ['{count} richieste approvate', '{count} requests approved'],
    'ui.req.selectedCount': ['{count} richieste selezionate', '{count} requests selected'],
    'ui.req.notDeniable': ['{count} richieste non rifiutabili', '{count} requests could not be rejected'],
    'ui.req.notDeniable.one': ['{count} richieste non rifiutabili', '{count} request could not be rejected'],
    'ui.req.denied': ['Richieste rifiutate', 'Requests rejected'],
    'ui.req.notCancellable': ['{count} richieste non annullabili', '{count} requests could not be cancelled'],
    'ui.req.notCancellable.one': ['{count} richieste non annullabili', '{count} request could not be cancelled'],
    'ui.req.cancelled': ['Richieste annullate', 'Requests cancelled'],
    'ui.req.noTracks': ["Nessuna traccia rilevata all'ultimo tentativo.", 'No track detected at the last attempt.'],
    'ui.req.denyTitle': ['Rifiuta richiesta', 'Reject request'],
    'ui.req.denyClose': ['Chiudi player', 'Close player'],
    'ui.req.denyReason': ['Motivo (opzionale, visibile al richiedente)', 'Reason (optional, visible to the requester)'],
    'ui.req.denyPlaceholder': ['Es. contenuto già presente in libreria', 'E.g. content already in the library'],
    'ui.req.fixTitle': ['Correggi richiesta', 'Correct request'],
    'ui.req.fixAudio': ["Tracce audio disponibili all'ultimo tentativo", 'Audio tracks available at the last attempt'],
    'ui.req.fixSourceId': ['ID sulla fonte', 'Source ID'],
    'ui.req.fixHint': ['Dopo la correzione, approva di nuovo la richiesta per riprovare.', 'After the correction, approve the request again to retry.'],
    'ui.req.fixSave': ['Salva correzione', 'Save correction'],
    // Downloads
    'ui.dl.conversionWaiting': ['Conversione in attesa', 'Conversion pending'],
    'ui.dl.sizeOf': ['{done} di ~{total}', '{done} of ~{total}'],
    'ui.dl.retryAt': ['Nuovo tentativo {retries}/{max} alle {at} · {error}', 'Retry {retries}/{max} at {at} · {error}'],
    'ui.dl.errorLower': ['errore', 'error'],
    'ui.dl.nextUp': ['Il prossimo a partire', 'Next to start'],
    'ui.dl.queuePosition': ['{position}° in coda', '#{position} in queue'],
    'ui.dl.sizeEstimated': ['La playlist non dichiara una dimensione: il totale è stimato sui segmenti già scaricati.', 'The playlist does not declare a size: the total is estimated from the segments already downloaded.'],
    'ui.dl.engine': ['Motore di download', 'Download engine'],
    'ui.dl.internalEngine': ['downloader interno', 'internal downloader'],
    'ui.dl.countOf': ['{shown} di {total}', '{shown} of {total}'],
    'ui.dl.nRunning': ['{count} in corso', '{count} running'],
    'ui.dl.nWaiting': ['{count} in attesa', '{count} waiting'],
    'ui.dl.nPaused': ['{count} in pausa', '{count} paused'],
    'ui.dl.nScheduled': ['{count} programmati', '{count} scheduled'],
    'ui.dl.nDone': ['{count} completati', '{count} completed'],
    'ui.dl.nFailed': ['{count} falliti', '{count} failed'],
    'ui.dl.cancelGroup': ['Annullare i {count} download rimasti del gruppo?', 'Cancel the {count} remaining downloads of the group?'],
    'ui.dl.cancelGroup.one': ['Annullare il download rimasto del gruppo?', 'Cancel the remaining download of the group?'],
    'ui.dl.cancelGroupRunning': ['Anche quello in corso viene interrotto.', 'The one in progress is stopped too.'],
    'ui.dl.cancelGroupPurge': ['I {count} episodi già scaricati vengono eliminati dalla libreria.', 'The {count} episodes already downloaded are deleted from the library.'],
    'ui.dl.cancelGroupPurge.one': ["L'episodio già scaricato viene eliminato dalla libreria.", 'The episode already downloaded is deleted from the library.'],
    'ui.dl.cancelGroupKeep': ['I {count} episodi già scaricati restano nella libreria.', 'The {count} episodes already downloaded stay in the library.'],
    'ui.dl.cancelGroupKeep.one': ["L'episodio già scaricato resta nella libreria.", 'The episode already downloaded stays in the library.'],
    'ui.dl.confirmStop': ['Interrompere il download?', 'Stop the download?'],
    'ui.dl.nothingToCancel': ['Non ci sono download o conversioni da annullare', 'There are no downloads or conversions to cancel'],
    'ui.dl.confirmCancelAll': ['Annullare tutti i {count} download/conversioni in corso? I file completati resteranno nella libreria.', 'Cancel all {count} running downloads/conversions? Completed files will stay in the library.'],
    'ui.dl.cancelledProcesses': ['Annullati {count} processi', '{count} processes cancelled'],
    'ui.dl.cancelledProcesses.one': ['Annullati {count} processi', '{count} process cancelled'],
    'ui.dl.cancelAllError': ['Impossibile annullare tutti i processi', 'Could not cancel all processes'],
    'ui.dl.refreshError': ['Impossibile aggiornare i download', 'Could not refresh the downloads'],
    'ui.dl.confirmClearFinished': ['Rimuovere {count} download completati o annullati dall’elenco?', 'Remove {count} completed or cancelled downloads from the list?'],
    'ui.dl.confirmClearFailed': ['Rimuovere {count} download con errore dall’elenco?', 'Remove {count} failed downloads from the list?'],
    // Search and title page
    'ui.search.raiplayCatalogOnly': ['Solo catalogo: i contenuti RaiPlay non sono scaricabili dal pannello', 'Catalog only: RaiPlay content cannot be downloaded from the panel'],
    'ui.search.openItem': ['Apri {name}', 'Open {name}'],
    'ui.search.openCard': ['Apri scheda', 'Open details'],
    'ui.search.unavailable': ['Non disponibile', 'Not available'],
    'ui.search.sourcePausedCopy': ['La sorgente è in pausa: copia salvata', 'The source is paused: saved copy'],
    'ui.search.updatedAt': ['Aggiornato alle {time}', 'Updated at {time}'],
    'ui.search.watchError': ['Impossibile aprire la visione', 'Could not open playback'],
    'ui.title.season': ['Stagione', 'Season'],
    'ui.title.notDownloadable': ['Contenuto non scaricabile dal pannello', 'Content cannot be downloaded from the panel'],
    'ui.title.raiplayNeedsPermission': ['Serve il permesso Download per RaiPlay', 'RaiPlay requires the Download permission'],
    // Library associations
    'ui.lib.type.film': ['Film', 'Movie'],
    'ui.lib.type.episode': ['Serie', 'Series'],
    'ui.lib.type.anime': ['Anime', 'Anime'],
    'ui.lib.origin.download': ['Scaricata', 'Downloaded'],
    'ui.lib.origin.matched': ['Riconosciuta per anno', 'Matched by year'],
    'ui.lib.origin.manual': ['Impostata a mano', 'Set manually'],
    'ui.lib.seasonsOffset': ['stagioni {offset}', 'seasons {offset}'],
    'ui.lib.episodesOffset': ['episodi {offset}', 'episodes {offset}'],
    'ui.lib.missing': ['Mancante', 'Missing'],
    'ui.lib.missingSince': ['Mancante dal {date}', 'Missing since {date}'],
    'ui.lib.missingTitle': ['La cartella non esiste più con questo nome', 'The folder no longer exists under this name'],
    'ui.lib.missingSuffix': ['(mancante)', '(missing)'],
    'ui.lib.loadError': ['Impossibile leggere le associazioni.', 'Could not read the associations.'],
    'ui.lib.libraryError': ['Impossibile leggere la libreria.', 'Could not read the library.'],
    'ui.lib.untitled': ['Titolo senza nome', 'Untitled'],
    'ui.lib.edit': ['Modifica associazione', 'Edit association'],
    'ui.lib.remove': ['Rimuovi associazione', 'Remove association'],
    'ui.lib.restore': ['Ripristina', 'Restore'],
    'ui.lib.empty': ['Nessuna associazione ancora: il pannello le crea a fine download.', 'No associations yet: the panel creates them when a download finishes.'],
    'ui.lib.noMatch': ['Nessuna associazione corrisponde al filtro.', 'No association matches the filter.'],
    'ui.lib.confirmRemove': ["Rimuovere l'associazione tra «{title}» e la cartella «{folder}»? Il pannello smette di cercarci questo titolo e non la riproporrà da solo. I file restano dove sono.", 'Remove the association between “{title}” and the folder “{folder}”? The panel stops looking for this title there and will not suggest it again on its own. The files stay where they are.'],
    'ui.lib.removed': ['Associazione rimossa', 'Association removed'],
    'ui.lib.restored': ['Associazione ripristinata', 'Association restored'],
    'ui.lib.saved': ['Associazione salvata', 'Association saved'],
    'ui.lib.checking': ['Verifica in corso...', 'Checking...'],
    'ui.lib.renamed': ['{count} ritrovate con un altro nome', '{count} found under another name'],
    'ui.lib.missingCount': ['{count} mancanti', '{count} missing'],
    'ui.lib.forgotten': ['{count} dimenticate dopo un mese', '{count} forgotten after a month'],
    'ui.lib.done': ['Fatto: {list}.', 'Done: {list}.'],
    'ui.lib.allInPlace': ['Tutte le cartelle sono al loro posto.', 'All folders are in place.'],
    'ui.lib.noFolder': ['Nessuna cartella associata.', 'No associated folder.'],
    'ui.lib.associate': ['Associa cartella', 'Associate folder'],
    'ui.lib.chooseFolder': ['Scegli una cartella', 'Choose a folder'],
    'ui.lib.inFolder': ['in «{folder}»', 'in “{folder}”'],
    'ui.lib.invalidOffsets': ['Con questi valori il primo episodio non avrebbe un numero valido.', 'With these values the first episode would not have a valid number.'],
    'ui.lib.previewAnime': ["L'episodio 1 diventa {code}{where}.", 'Episode 1 becomes {code}{where}.'],
    'ui.lib.previewSeries': ['S01E01 diventa {code}{where}; le altre stagioni si spostano allo stesso modo.', 'S01E01 becomes {code}{where}; the other seasons shift the same way.'],
    'ui.lib.idRequired': ["Serve l'ID del titolo.", 'The title ID is required.'],
    'ui.lib.titleId': ['ID del titolo', 'Title ID'],
    'ui.lib.titleIdHint': ['Lo trovi in fondo alla scheda Info della pagina del titolo.', 'You find it at the bottom of the Info card on the title page.'],
    'ui.lib.seasonShift': ['Spostamento stagioni', 'Season shift'],
    'ui.lib.episodeShift': ['Spostamento episodi', 'Episode shift'],
    'ui.lib.folderHint': ['Una cartella scelta qui decide anche dove finiscono i prossimi download di questo titolo. Nessun file viene spostato o rinominato.', 'A folder chosen here also decides where the next downloads of this title go. No file is moved or renamed.'],
    // Settings
    'ui.settings.tabs': ['Sezioni impostazioni', 'Settings sections'],
    'ui.settings.general': ['Generali', 'General'],
    'ui.settings.generalHint': ['Preferenze generali dell’interfaccia e delle azioni.', 'General interface and action preferences.'],
    'ui.settings.confirmations': ['Conferme e notifiche del pannello', 'Panel confirmations and notifications'],
    'ui.settings.confirmationsHint': ['Disattivandola, le azioni non chiedono conferma e il pannello non registra né inoltra notifiche nel campanellino.', 'When it is off, actions do not ask for confirmation and the panel neither records nor forwards notifications to the bell.'],
    'ui.settings.theme': ['Tema dell’interfaccia', 'Interface theme'],
    'ui.settings.themeHint': ['Il tema cambia colori, sfondi e pulsanti senza modificare le impostazioni del server.', 'The theme changes colors, backgrounds and buttons without changing the server settings.'],
    'ui.theme.dark': ['Scuro', 'Dark'],
    'ui.theme.blue': ['Blu', 'Blue'],
    'ui.theme.graphite': ['Grafite', 'Graphite'],
    'ui.theme.contrast': ['Contrasto elevato', 'High contrast'],
    'ui.settings.diagTitle': ['Diagnostica e configurazione', 'Diagnostics and configuration'],
    'ui.settings.diagHint': ['Controlla lo stato locale del portale e salva le impostazioni applicative in un file. Il backup non include password, token o canali notifiche.', 'Check the local state of the portal and save the application settings to a file. The backup does not include passwords, tokens or notification channels.'],
    'ui.settings.diagnostics': ['Diagnostica', 'Diagnostics'],
    'ui.settings.export': ['Esporta impostazioni', 'Export settings'],
    'ui.settings.restore': ['Ripristina impostazioni', 'Restore settings'],
    'ui.settings.collectingDiagnostics': ['Raccolta diagnostica in corso…', 'Collecting diagnostics…'],
    'ui.settings.backupExported': ['Backup esportato.', 'Backup exported.'],
    'ui.settings.backupInvalid': ['Backup non valido.', 'Invalid backup.'],
    'ui.settings.confirmRestore': ['Sostituire le impostazioni applicative con quelle del backup?', 'Replace the application settings with the ones from the backup?'],
    'ui.settings.restored': ['Impostazioni ripristinate. Ricarica la pagina per applicarle ovunque.', 'Settings restored. Reload the page to apply them everywhere.'],
    'ui.settings.sourceProfile': ['Profilo sorgente', 'Source profile'],
    'ui.profile.conservative': ['Conservativo', 'Conservative'],
    'ui.profile.fast': ['Veloce', 'Fast'],
    'ui.profile.free': ['Libero', 'Free'],
    'ui.profile.custom': ['Personalizzato', 'Custom'],
    'ui.settings.sourceRequests': ['Richieste alla sorgente / ora', 'Requests to the source / hour'],
    'ui.settings.sourceRequestsHint': ['0 = nessun limite applicativo (solo con il consenso del profilo Libero, 300). Il backoff per errori della sorgente resta attivo.', '0 = no application limit (only with the Free profile consent, 300). Backoff on source errors stays active.'],
    'ui.settings.freeDisclaimer': ['Il profilo Libero disattiva il budget orario applicativo e può aumentare il rischio di rate limit, blocchi IP o Cloudflare. Proseguendo accetti questo rischio.', 'The Free profile turns off the application hourly budget and can increase the risk of rate limits, IP blocks or Cloudflare. By continuing you accept this risk.'],
    'ui.settings.freeAck': ['Ho compreso e accetto il rischio.', 'I understand and accept the risk.'],
    'ui.settings.requestsRange': ['Le richieste/ora devono essere comprese tra 0 e 300.', 'Requests/hour must be between 0 and 300.'],
    'ui.settings.freeNeedsConsent': ['Per usare il profilo Libero devi accettare il disclaimer.', 'To use the Free profile you must accept the disclaimer.'],
    'ui.vpn.closeTitle': ['Termina il gestore SoftEther e ne toglie l’icona dalla tray. Una connessione VPN attiva resta attiva.', 'Quits the SoftEther manager and removes its icon from the tray. An active VPN connection stays active.'],
    'ui.vpn.hideTitle': ['Riporta il gestore nella tray. Il programma resta in esecuzione.', 'Moves the manager back to the tray. The program keeps running.'],
    'ui.stream.connecting': ['Connessione...', 'Connecting...'],
    'ui.card.watch': ['Riproduci', 'Play'],
    'ui.dl.group': ['Gruppo', 'Group'],
    'ui.req.total': ['Totali', 'Total'],
    'ui.phase.video': ['Video', 'Video'],
    'ui.phase.audio': ['Audio', 'Audio'],
    'ui.phase.join': ['Join', 'Join'],
    'ui.phase.merge': ['Merge', 'Merge'],
    'catalog.rai.0': ["Hero", "Hero"],
    'catalog.rai.1': ["Da Non Perdere", "Don't Miss"],
    'catalog.rai.2': ["Top 10 RaiPlay", "Top 10 RaiPlay"],
    'catalog.rai.3': ["Un Natale da Favola", "A Fairytale Christmas"],
    'catalog.rai.4': ["I regali di RaiPlay Bambini", "RaiPlay Kids gifts"],
    'catalog.rai.5': ["I Cult dei Bambini", "Kids' favourites"],
    'catalog.rai.6': ["La magia del Natale", "The magic of Christmas"],
    'catalog.rai.7': ["Commedie sotto l'albero", "Comedies under the tree"],
    'catalog.rai.8': ["Natale in casa De Filippo", "Christmas at the De Filippo house"],
    'catalog.rai.9': ["Natale all'italiana", "Italian-style Christmas"],
    'catalog.rai.10': ["Stelle di Natale", "Christmas stars"],
    'catalog.rai.11': ["Serie Original RaiPlay", "RaiPlay Original series"],
    'catalog.rai.12': ["Programmi Original", "Original programmes"],
    'catalog.rai.13': ["Offerta Bambini in Esclusiva", "Exclusive kids offer"],
    'catalog.rai.14': ["Film in Esclusiva", "Exclusive films"],
    'catalog.rai.15': ["Crime - Delitti e Misteri", "Crime - Murders and mysteries"],
    'catalog.rai.16': ["L'informazione Rai", "Rai news"],
    'catalog.rai.17': ["L'Italia delle Regioni", "Italy's regions"],
    'catalog.rai.18': ["Film", "Film"],
    'catalog.rai.19': ["Film anche in lingua originale", "Films in original language"],
    'catalog.rai.20': ["Serie italiane", "Italian series"],
    'catalog.rai.21': ["Serie internazionali", "International series"],
    'catalog.rai.22': ["Docu-Serie", "Docu-series"],
    'catalog.rai.23': ["Documentari", "Documentaries"],
    'catalog.rai.24': ["Intrattenimento", "Entertainment"],
    'catalog.rai.25': ["Approfondimento", "In-depth"],
    'catalog.rai.26': ["Cronaca e attualità", "News and current affairs"],
    'catalog.rai.27': ["Sport", "Sport"],
    'catalog.rai.28': ["Teche Rai", "Rai Archives"],
    'catalog.rai.29': ["Teen", "Teen"],
    'catalog.rai.30': ["Musica italiana", "Italian music"],
    'catalog.rai.31': ["Musica internazionale", "International music"],
    'catalog.rai.32': ["Scuola e Learning", "School and Learning"],
    'catalog.rai.33': ["Divulgazione", "Popular science"],
    'catalog.rai.34': ["Sostenibilità", "Sustainability"],
    'catalog.rai.35': ["Istituzioni", "Institutions"],
    'catalog.rai.36': ["Programmi", "Programmes"],
    'catalog.rai.37': ["Original", "Original"],
    'catalog.rai.38': ["Musica e teatro", "Music and theatre"],
    'ui.vpn.stopInstall': ['Interrompi installazione', 'Stop installation'],
    'ui.vpn.installStopped': ['Installazione interrotta', 'Installation stopped'],
    'ui.vpn.managerNotOpen': ['Il gestore VPN non era aperto.', 'The VPN manager was not open.'],
    'ui.vpn.managerClosed': ['Gestore VPN chiuso. Un’eventuale connessione attiva resta attiva.', 'VPN manager closed. Any active connection stays active.'],
    // Engines: yt-dlp, aria2c, FFmpeg
    'ui.ffmpeg.update': ['Aggiorna FFmpeg', 'Update FFmpeg'],
    'ui.ffmpeg.hint': ['Disponibile indipendentemente dal profilo hardware: aggiorna il fallback FFmpeg verificato.', 'Available regardless of the hardware profile: updates the verified FFmpeg fallback.'],
    'ui.ffmpeg.confirm': ['Scaricare e installare la versione FFmpeg inclusa nel wheel PyPI verificato con SHA-256?', 'Download and install the FFmpeg build included in the SHA-256-verified PyPI wheel?'],
    'ui.ffmpeg.downloading': ['Download e verifica FFmpeg in corso…', 'Downloading and verifying FFmpeg…'],
    'ui.ffmpeg.installed': ['FFmpeg {version} installato. Rileva nuovamente gli encoder.', 'FFmpeg {version} installed. Detect the encoders again.'],
    'ui.ffmpeg.failed': ['Aggiornamento FFmpeg non riuscito.', 'FFmpeg update failed.'],
    'ui.ytdlp.check': ['Controlla yt-dlp', 'Check yt-dlp'],
    'ui.ytdlp.hint': ['Motore dei download RaiPlay (yt-dlp.exe). Controllo e aggiornamento su richiesta da GitHub, verificati con SHA-256.', 'RaiPlay download engine (yt-dlp.exe). Checked and updated on request from GitHub, verified with SHA-256.'],
    'ui.ytdlp.busy': ['yt-dlp {latest} disponibile: aggiorna quando i download RaiPlay sono terminati.', 'yt-dlp {latest} available: update once the RaiPlay downloads have finished.'],
    'ui.ytdlp.confirmInstall': ['Scaricare yt-dlp {latest} da GitHub? Il file viene verificato con SHA-256.', 'Download yt-dlp {latest} from GitHub? The file is verified with SHA-256.'],
    'ui.aria2.check': ['Controlla aria2c', 'Check aria2c'],
    'ui.aria2.hint': ['Motore opzionale per i segmenti HLS (aria2c.exe). Se non è nel PATH, il controllo offre il download da GitHub, verificato con SHA-256.', 'Optional engine for HLS segments (aria2c.exe). If it is not on the PATH, the check offers the download from GitHub, verified with SHA-256.'],
    'ui.aria2.installFromSystem': ['aria2c non è installato: installalo dal sistema e mettilo nel PATH.', 'aria2c is not installed: install it on the system and add it to the PATH.'],
    'ui.aria2.busy': ['Ci sono download con aria2c in corso: riprova quando sono terminati.', 'Downloads using aria2c are running: try again once they have finished.'],
    'ui.aria2.confirmInstall': ["Scaricare aria2c {latest} da GitHub? Il file viene verificato con SHA-256 e installato nella cartella dell'app.", 'Download aria2c {latest} from GitHub? The file is verified with SHA-256 and installed in the app folder.'],
    'ui.tool.checking': ['Controllo {tool}…', 'Checking {tool}…'],
    'ui.tool.cannotReadLatest': ["impossibile leggere l'ultima versione su GitHub.", 'could not read the latest version on GitHub.'],
    'ui.tool.githubUnreachable': ['GitHub non è raggiungibile.', 'GitHub is unreachable.'],
    'ui.tool.missingOffline': ['{tool} non è installato e GitHub non è raggiungibile.', '{tool} is not installed and GitHub is unreachable.'],
    'ui.tool.missingReason': ['{tool} non è installato: {reason}', '{tool} is not installed: {reason}'],
    'ui.tool.upToDate': ['{tool} {installed} aggiornato.', '{tool} {installed} is up to date.'],
    'ui.tool.updateFromSystem': ['{tool} {installed} installato, {latest} disponibile: aggiornalo dal sistema.', '{tool} {installed} installed, {latest} available: update it on the system.'],
    'ui.tool.installFromSystem': ['{tool} non è installato: installalo dal sistema.', '{tool} is not installed: install it on the system.'],
    'ui.tool.confirmUpdate': ['Aggiornare {tool} {installed} alla {latest}? Il file viene scaricato da GitHub e verificato con SHA-256.', 'Update {tool} {installed} to {latest}? The file is downloaded from GitHub and verified with SHA-256.'],
    'ui.tool.installedAvailable': ['{tool} {installed} installato, {latest} disponibile.', '{tool} {installed} installed, {latest} available.'],
    'ui.tool.notInstalled': ['{tool} non è installato.', '{tool} is not installed.'],
    'ui.tool.downloading': ['Download e verifica di {tool} in corso…', 'Downloading and verifying {tool}…'],
    'ui.tool.installed': ['{tool} {version} installato.', '{tool} {version} installed.'],
    'ui.tool.checkFailed': ['Controllo {tool} non riuscito.', '{tool} check failed.'],
  };
  Object.entries(extraCatalog).forEach(([key, [it, en]]) => pageCatalog.push({key, it, en}));
  const pageKeys = new Map();
  const renderedMessages = new Map();
  pageCatalog.forEach(({key, it, en}) => {
    translations.it[key] = it;
    translations.en[key] = en;
    pageKeys.set(it, key);
    pageKeys.set(en, key);
  });

  // Only exact, known interface messages are translated. User input, paths,
  // technical logs and unknown server details are preserved.
  function message(text) {
    if (typeof text === 'string' && text.startsWith('Value error, ')) {
      return translate('settings.backend.validation', {reason: message(text.slice(13))});
    }
    return resolve(describe(text));
  }

  function describe(text) {
    if (renderedMessages.has(text)) return renderedMessages.get(text);
    const key = pageKeys.get(text);
    if (key) return {key};
    // Parameterized server details retain their actual values, including
    // rejected paths and diagnostic reasons. No API contract is changed.
    for (const entry of pageCatalog) {
      if (!entry.key.startsWith('login.') && !entry.key.startsWith('settings.backend.') && entry.key !== 'settings.folderUnavailable') continue;
      const names = [];
      const pattern = entry.it.split(/(\{\w+\})/).map(part => {
        if (/^\{\w+\}$/.test(part)) { names.push(part.slice(1, -1)); return '([\\s\\S]*?)'; }
        return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      }).join('');
      if (!names.length) continue;
      const match = String(text).match(new RegExp('^' + pattern + '$'));
      if (match) return {key: entry.key, params: Object.fromEntries(names.map((name, index) => [name, match[index + 1]]))};
    }
    return {text};
  }

  function resolve(descriptor) {
    if (!descriptor.key) return descriptor.text;
    let params = descriptor.params;
    if (descriptor.key === 'settings.encoder.status') {
      params = {...params, status: message(params.status), label: message(params.label)};
    }
    if (descriptor.key === 'settings.folderUnavailable' || descriptor.key === 'settings.backend.validation') {
      params = {...params, reason: message(params.reason)};
    }
    return translate(descriptor.key, params);
  }

  function preferredLanguage() {
    let saved;
    try { saved = localStorage.getItem('sc-panel-language'); } catch (_) { /* private browsing */ }
    if (saved === 'it' || saved === 'en') return saved;
    return (navigator.language || '').toLowerCase().startsWith('it') ? 'it' : 'en';
  }

  function applyLanguage(language, persist) {
    const lang = translations[language] ? language : 'it';
    if (persist) {
      try { localStorage.setItem('sc-panel-language', lang); } catch (_) { /* session-only choice */ }
    }
    activeLanguage = lang;
    document.documentElement.lang = lang;
    localize();
    ['title', 'aria-label'].forEach(attribute => {
      document.querySelectorAll('[data-i18n-' + attribute + ']').forEach(node => {
        node.setAttribute(attribute, translate(node.getAttribute('data-i18n-' + attribute)));
      });
    });
    document.querySelectorAll('[data-language]').forEach((button) => {
      button.classList.toggle('active', button.dataset.language === lang);
      button.setAttribute('aria-pressed', button.dataset.language === lang ? 'true' : 'false');
    });
    window.dispatchEvent(new CustomEvent('sc:language-changed', {detail: {language: lang}}));
  }

  function translate(key, params) {
    const lang = activeLanguage || preferredLanguage();
    const pluralKey = params && typeof params.count === 'number'
      ? key + '.' + new Intl.PluralRules(lang).select(params.count) : key;
    let value = translations[lang]?.[pluralKey] || translations[lang]?.[key] || translations.it[pluralKey] || translations.it[key] || key;
    Object.entries(params || {}).forEach(([name, replacement]) => {
      value = value.replaceAll(`{${name}}`, () => String(replacement));
    });
    // Bound the cache: it supports in-place translation of current feedback,
    // not a history of every message produced during a long session.
    if (renderedMessages.size >= 512) renderedMessages.delete(renderedMessages.keys().next().value);
    renderedMessages.set(value, {key, params: params ? {...params} : undefined});
    return value;
  }

  function localize(root = document) {
    root.querySelectorAll('[data-i18n]').forEach(node => {
      node.textContent = translate(node.dataset.i18n);
    });
    ['title', 'aria-label', 'placeholder'].forEach(attribute => {
      root.querySelectorAll('[data-i18n-' + attribute + ']').forEach(node => {
        node.setAttribute(attribute, translate(node.getAttribute('data-i18n-' + attribute)));
      });
    });
  }

  window.t = translate;
  window.scLanguage = {apply: (language) => applyLanguage(language, true), current: () => activeLanguage || preferredLanguage(), t: translate, localize, message, describe, resolve};
  document.addEventListener('DOMContentLoaded', () => {
    applyLanguage(preferredLanguage(), false);
    document.querySelectorAll('[data-language]').forEach((button) => {
      button.addEventListener('click', () => applyLanguage(button.dataset.language, true));
    });
  });
})();
