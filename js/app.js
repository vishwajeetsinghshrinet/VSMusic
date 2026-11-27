// VSMusic - local-first browser music player
const musicFiles = document.getElementById("musicFiles");
const selectMusicButton = document.getElementById("selectMusicButton");
const openFolderButton = document.getElementById("openFolderButton");
const searchInput = document.getElementById("searchInput");
const songList = document.querySelector(".song-list");
const emptyLibrary = document.getElementById("emptyLibrary");
const libraryCount = document.getElementById("libraryCount");
const filterButtons = document.querySelectorAll(".filter-button");
const recentList = document.getElementById("recentList");
const emptyRecent = document.getElementById("emptyRecent");
const audioPlayer = document.getElementById("audioPlayer");
const songTitle = document.getElementById("songTitle");
const artistName = document.getElementById("artistName");
const albumArt = document.querySelector(".album-art");
const playButton = document.getElementById("playButton");
const previousButton = document.getElementById("previousButton");
const nextButton = document.getElementById("nextButton");
const shuffleButton = document.getElementById("shuffleButton");
const repeatButton = document.getElementById("repeatButton");
const progressBar = document.getElementById("progressBar");
const currentTime = document.getElementById("currentTime");
const duration = document.getElementById("duration");
const volumeBar = document.getElementById("volumeBar");
const playerStatus = document.getElementById("playerStatus");
const visualizer = document.getElementById("visualizer");
const themeButtons = document.querySelectorAll(".theme-button");
const installAppButton = document.getElementById("installAppButton");

let songs = [];
let currentSongIndex = -1;
let isShuffle = false;
let isRepeat = false;
let activeFilter = "all";
let favoriteSongIds = new Set(readStored("vsmusic-favorites", []));
let recentTracks = readStored("vsmusic-recent", []);
let audioContext;
let analyser;
let visualizationFrame;
let frequencyData;
let activeTheme = readStored("vsmusic-theme", "purple");
let deferredInstallPrompt;
let serviceWorkerRegistration;
let isApplyingUpdate = false;

selectMusicButton.addEventListener("click", () => musicFiles.click());
musicFiles.addEventListener("change", ({ target }) => {
  addMusicFiles(Array.from(target.files));
  target.value = "";
});
if ("showDirectoryPicker" in window) {
  openFolderButton.hidden = false;
  openFolderButton.addEventListener("click", openRememberedFolder);
}
searchInput.addEventListener("input", renderSongList);
filterButtons.forEach((button) => button.addEventListener("click", () => {
  activeFilter = button.dataset.filter;
  filterButtons.forEach((item) => {
    const active = item === button;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", String(active));
  });
  renderSongList();
}));
themeButtons.forEach((button) => button.addEventListener("click", () => applyTheme(button.dataset.theme)));
applyTheme(activeTheme, false);
renderRecentList();
if (/iPad|iPhone|iPod/.test(navigator.userAgent) && !navigator.standalone) installAppButton.hidden = false;
if (readStored("vsmusic-app-installed", false) || window.matchMedia("(display-mode: standalone)").matches) setInstalledShortcut();

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  saveStored("vsmusic-app-installed", false);
  installAppButton.dataset.state = "install";
  installAppButton.disabled = false;
  installAppButton.classList.remove("update-ready", "installed");
  installAppButton.hidden = false;
});
installAppButton.addEventListener("click", async () => {
  if (installAppButton.dataset.state === "update" && serviceWorkerRegistration?.waiting) {
    isApplyingUpdate = true;
    serviceWorkerRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
    setStatus("Updating Music app…");
    return;
  }
  if (!deferredInstallPrompt) {
    setStatus("To install: use your browser menu and choose Add to Home Screen.");
    return;
  }
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = undefined;
  installAppButton.hidden = true;
});
window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = undefined;
  saveStored("vsmusic-app-installed", true);
  setInstalledShortcut();
  setStatus("Music app installed. It is ready to open offline.");
});

function addMusicFiles(files) {
  const newSongs = files
    .filter((file) => file.type.startsWith("audio/"))
    .map((file) => ({ id: `${file.name}-${file.size}-${file.lastModified}`, name: file.name.replace(/\.[^/.]+$/, ""), artist: "Unknown Artist", cover: null, file, url: URL.createObjectURL(file) }))
    .filter((song) => !songs.some((existingSong) => existingSong.id === song.id));
  songs.push(...newSongs);
  newSongs.forEach((song) => readMetadata(song.file, song));
  renderSongList();
  if (currentSongIndex === -1 && songs.length) loadSong(0);
  if (!newSongs.length && files.length) setStatus("Those tracks are already in your library.");
}

function renderSongList() {
  const query = searchInput.value.trim().toLocaleLowerCase();
  songList.replaceChildren();
  emptyLibrary.hidden = songs.length !== 0;
  libraryCount.textContent = songs.length ? `${songs.length} ${songs.length === 1 ? "song" : "songs"}` : "No songs added";
  songs.forEach((song, index) => {
    if ((activeFilter === "favorites" && !favoriteSongIds.has(song.id)) || (query && !`${song.name} ${song.artist}`.toLocaleLowerCase().includes(query))) return;
    const item = document.createElement("article");
    item.className = "song-item";
    item.classList.toggle("active", index === currentSongIndex);
    item.tabIndex = 0;
    item.setAttribute("role", "button");
    item.setAttribute("aria-label", `Play ${song.name}`);
    const cover = document.createElement("div");
    cover.className = "song-cover";
    setCover(cover, song, "");
    const info = document.createElement("div");
    info.className = "song-info";
    const title = document.createElement("h3");
    title.textContent = song.name;
    const artist = document.createElement("p");
    artist.textContent = song.artist;
    info.append(title, artist);
    const favoriteButton = document.createElement("button");
    favoriteButton.type = "button";
    favoriteButton.className = "favorite-button";
    favoriteButton.classList.toggle("selected", favoriteSongIds.has(song.id));
    favoriteButton.setAttribute("aria-label", `${favoriteSongIds.has(song.id) ? "Remove" : "Add"} ${song.name} ${favoriteSongIds.has(song.id) ? "from" : "to"} favorites`);
    favoriteButton.setAttribute("aria-pressed", String(favoriteSongIds.has(song.id)));
    favoriteButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.9-8.6a5.5 5.5 0 0 0-.1-7.8Z"/></svg>';
    favoriteButton.addEventListener("click", (event) => { event.stopPropagation(); toggleFavorite(song.id); });
    const button = document.createElement("button");
    button.type = "button";
    button.className = "song-menu";
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7V5Z"/></svg>';
    button.setAttribute("aria-label", `Play ${song.name}`);
    item.append(cover, info, favoriteButton, button);
    const playSelectedSong = () => { loadSong(index); playSong(); };
    item.addEventListener("click", playSelectedSong);
    item.addEventListener("keydown", (event) => {
      if (event.target.closest("button")) return;
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); playSelectedSong(); }
    });
    songList.append(item);
  });
}

function setCover(container, song, alt) {
  container.replaceChildren();
  if (song.cover) {
    const image = document.createElement("img");
    image.src = song.cover;
    image.alt = alt;
    container.append(image);
  } else {
    const note = document.createElement("span");
    note.textContent = "♪";
    container.append(note);
  }
}

function loadSong(index) {
  if (!songs[index]) return;
  currentSongIndex = index;
  const song = songs[index];
  audioPlayer.src = song.url;
  audioPlayer.load();
  songTitle.textContent = song.name;
  artistName.textContent = song.artist;
  setCover(albumArt, song, "Album artwork");
  progressBar.value = 0;
  currentTime.textContent = duration.textContent = "0:00";
  updateMediaSession(song);
  renderSongList();
}

async function playSong() {
  if (currentSongIndex === -1 && songs.length) loadSong(0);
  if (currentSongIndex === -1) return;
  try {
    await setupVisualizer();
    await audioPlayer.play();
  }
  catch (error) { setStatus("Playback could not start. Tap play again or choose another track."); console.error("Playback error:", error); }
}
function pauseSong() { audioPlayer.pause(); }

playButton.addEventListener("click", () => audioPlayer.paused ? playSong() : pauseSong());
previousButton.addEventListener("click", () => {
  if (!songs.length) return;
  loadSong(currentSongIndex <= 0 ? songs.length - 1 : currentSongIndex - 1);
  playSong();
});
nextButton.addEventListener("click", () => playNextSong(true));
function playNextSong(wrap) {
  if (!songs.length) return false;
  let next;
  if (isShuffle && songs.length > 1) {
    do next = Math.floor(Math.random() * songs.length); while (next === currentSongIndex);
  } else {
    next = currentSongIndex + 1;
    if (next >= songs.length) { if (!wrap) return false; next = 0; }
  }
  loadSong(next);
  playSong();
  return true;
}

audioPlayer.addEventListener("ended", () => {
  if (isRepeat) { audioPlayer.currentTime = 0; playSong(); }
  else if (!playNextSong(false)) { setPlayButtonIcon(false); setStatus("End of queue."); }
});
audioPlayer.addEventListener("play", () => { setPlayButtonIcon(true); setStatus(""); recordRecentTrack(); drawVisualizer(); });
audioPlayer.addEventListener("pause", () => { setPlayButtonIcon(false); stopVisualizer(); });
audioPlayer.addEventListener("error", () => setStatus("This audio file could not be played."));
audioPlayer.addEventListener("timeupdate", () => {
  if (!Number.isFinite(audioPlayer.duration)) return;
  progressBar.value = (audioPlayer.currentTime / audioPlayer.duration) * 100;
  currentTime.textContent = formatTime(audioPlayer.currentTime);
});
audioPlayer.addEventListener("loadedmetadata", () => { duration.textContent = formatTime(audioPlayer.duration); });
progressBar.addEventListener("input", () => {
  if (Number.isFinite(audioPlayer.duration)) audioPlayer.currentTime = (Number(progressBar.value) / 100) * audioPlayer.duration;
});
volumeBar.addEventListener("input", () => { audioPlayer.volume = Number(volumeBar.value); });
shuffleButton.addEventListener("click", () => {
  isShuffle = !isShuffle;
  shuffleButton.classList.toggle("selected", isShuffle);
  shuffleButton.setAttribute("aria-pressed", String(isShuffle));
});
repeatButton.addEventListener("click", () => {
  isRepeat = !isRepeat;
  repeatButton.classList.toggle("selected", isRepeat);
  repeatButton.setAttribute("aria-pressed", String(isRepeat));
});

function readMetadata(file, song) {
  if (!window.jsmediatags) return;
  window.jsmediatags.read(file, {
    onSuccess: ({ tags }) => {
      const fallback = extractFilenameMetadata(file.name);
      song.name = tags.title || fallback.title;
      song.artist = tags.artist || fallback.artist;
      if (tags.picture) song.cover = pictureToDataUrl(tags.picture);
      renderSongList();
      if (songs[currentSongIndex] === song) refreshCurrentSongMetadata(song);
    },
    onError: () => {
      const fallback = extractFilenameMetadata(file.name);
      song.name = fallback.title;
      song.artist = fallback.artist;
      renderSongList();
    },
  });
}
function refreshCurrentSongMetadata(song) {
  songTitle.textContent = song.name;
  artistName.textContent = song.artist;
  setCover(albumArt, song, "Album artwork");
  updateMediaSession(song);
}
function pictureToDataUrl(picture) {
  let binary = "";
  picture.data.forEach((byte) => { binary += String.fromCharCode(byte); });
  return `data:${picture.format};base64,${btoa(binary)}`;
}
function extractFilenameMetadata(filename) {
  const cleanName = filename.replace(/\.[^/.]+$/, "").replace(/\s*\(?\b(128|192|256|320)\s*kbps?\b\)?/gi, "");
  if (cleanName.includes(" - ")) {
    const parts = cleanName.split(" - ");
    return { artist: parts[0].trim() || "Unknown Artist", title: parts.slice(1).join(" - ").trim() || cleanName };
  }
  return { artist: "Unknown Artist", title: cleanName.trim() || "Untitled" };
}
function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "0:00";
  return `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60).toString().padStart(2, "0")}`;
}
function setStatus(message) { playerStatus.textContent = message; }
function toggleFavorite(songId) {
  if (favoriteSongIds.has(songId)) favoriteSongIds.delete(songId);
  else favoriteSongIds.add(songId);
  saveStored("vsmusic-favorites", [...favoriteSongIds]);
  renderSongList();
}
function recordRecentTrack() {
  const song = songs[currentSongIndex];
  if (!song) return;
  recentTracks = [{ id: song.id, name: song.name, artist: song.artist }, ...recentTracks.filter((track) => track.id !== song.id)].slice(0, 8);
  saveStored("vsmusic-recent", recentTracks);
  renderRecentList();
}
function renderRecentList() {
  recentList.replaceChildren();
  emptyRecent.hidden = recentTracks.length !== 0;
  recentTracks.forEach((track) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "recent-item";
    const icon = document.createElement("span");
    icon.className = "recent-icon";
    icon.textContent = "♪";
    const text = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = track.name;
    const artist = document.createElement("small");
    artist.textContent = track.artist;
    text.append(title, artist);
    item.append(icon, text);
    item.addEventListener("click", () => {
      const songIndex = songs.findIndex((song) => song.id === track.id);
      if (songIndex === -1) setStatus("Add this local music file again to play it.");
      else { loadSong(songIndex); playSong(); }
    });
    recentList.append(item);
  });
}
async function openRememberedFolder() {
  try {
    let handle = await getFolderHandle();
    if (!handle || await handle.requestPermission({ mode: "read" }) !== "granted") {
      handle = await window.showDirectoryPicker({ mode: "read" });
      await saveFolderHandle(handle);
    }
    const files = [];
    for await (const entry of handle.values()) {
      if (entry.kind === "file") files.push(await entry.getFile());
    }
    addMusicFiles(files);
    setStatus(files.length ? "Music folder opened." : "No audio files found in this folder.");
  } catch (error) {
    if (error.name !== "AbortError") setStatus("Could not open this music folder.");
  }
}
function openMusicDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("vsmusic-files", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("handles");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function getFolderHandle() {
  const database = await openMusicDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction("handles", "readonly").objectStore("handles").get("music-folder");
    request.onsuccess = () => { database.close(); resolve(request.result); };
    request.onerror = () => { database.close(); reject(request.error); };
  });
}
async function saveFolderHandle(handle) {
  const database = await openMusicDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction("handles", "readwrite").objectStore("handles").put(handle, "music-folder");
    request.onsuccess = () => { database.close(); resolve(); };
    request.onerror = () => { database.close(); reject(request.error); };
  });
}
async function setupVisualizer() {
  if (audioContext) {
    if (audioContext.state === "suspended") await audioContext.resume();
    return;
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  audioContext = new AudioContextClass();
  const source = audioContext.createMediaElementSource(audioPlayer);
  analyser = audioContext.createAnalyser();
  analyser.fftSize = 64;
  frequencyData = new Uint8Array(analyser.frequencyBinCount);
  source.connect(analyser);
  analyser.connect(audioContext.destination);
  await audioContext.resume();
}
function drawVisualizer() {
  if (!analyser || audioPlayer.paused) return;
  const context = visualizer.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const width = visualizer.clientWidth;
  const height = visualizer.clientHeight;
  if (visualizer.width !== width * ratio || visualizer.height !== height * ratio) {
    visualizer.width = width * ratio;
    visualizer.height = height * ratio;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  analyser.getByteFrequencyData(frequencyData);
  const barWidth = width / frequencyData.length;
  frequencyData.forEach((value, index) => {
    const barHeight = Math.max(3, (value / 255) * height);
    context.fillStyle = `rgba(246, 245, 255, ${0.3 + (value / 255) * 0.65})`;
    context.fillRect(index * barWidth + 1, height - barHeight, Math.max(2, barWidth - 2), barHeight);
  });
  visualizationFrame = requestAnimationFrame(drawVisualizer);
}
function stopVisualizer() {
  cancelAnimationFrame(visualizationFrame);
  const context = visualizer.getContext("2d");
  context.clearRect(0, 0, visualizer.width, visualizer.height);
}
function readStored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; }
  catch { return fallback; }
}
function saveStored(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch (error) { console.warn("Could not save player data:", error); }
}
function applyTheme(theme, shouldSave = true) {
  activeTheme = ["purple", "light", "amoled"].includes(theme) ? theme : "purple";
  document.body.classList.remove("theme-purple", "theme-light", "theme-amoled");
  document.body.classList.add(`theme-${activeTheme}`);
  themeButtons.forEach((button) => {
    const active = button.dataset.theme === activeTheme;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  document.querySelector('meta[name="theme-color"]').content = activeTheme === "light" ? "#eef1fb" : activeTheme === "amoled" ? "#000000" : "#0b1020";
  if (shouldSave) saveStored("vsmusic-theme", activeTheme);
}
function setPlayButtonIcon(isPlaying) {
  playButton.setAttribute("aria-label", isPlaying ? "Pause" : "Play");
  playButton.innerHTML = isPlaying
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7V5Z"/></svg>';
}
function updateMediaSession(song) {
  if (!("mediaSession" in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: song.name, artist: song.artist, artwork: song.cover ? [{ src: song.cover }] : [] });
}
if ("mediaSession" in navigator) {
  navigator.mediaSession.setActionHandler("play", playSong);
  navigator.mediaSession.setActionHandler("pause", pauseSong);
  navigator.mediaSession.setActionHandler("previoustrack", () => previousButton.click());
  navigator.mediaSession.setActionHandler("nexttrack", () => nextButton.click());
  navigator.mediaSession.setActionHandler("seekto", ({ seekTime }) => { audioPlayer.currentTime = seekTime; });
}
if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      serviceWorkerRegistration = await navigator.serviceWorker.register("./service-worker.js");
      watchForUpdate(serviceWorkerRegistration);
    } catch (error) {
      console.error("Service worker registration failed:", error);
    }
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (isApplyingUpdate) window.location.reload();
  });
}
function watchForUpdate(registration) {
  if (registration.waiting && navigator.serviceWorker.controller) showUpdateShortcut();
  registration.addEventListener("updatefound", () => {
    const worker = registration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed" && navigator.serviceWorker.controller) showUpdateShortcut();
    });
  });
}
function showUpdateShortcut() {
  deferredInstallPrompt = undefined;
  installAppButton.dataset.state = "update";
  installAppButton.hidden = false;
  installAppButton.disabled = false;
  installAppButton.setAttribute("aria-label", "Update Music app");
  installAppButton.title = "Update Music app";
  installAppButton.classList.remove("installed");
  installAppButton.classList.add("update-ready");
  installAppButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0 2 5M20 4v7h-7"/></svg>';
}
function setInstalledShortcut() {
  installAppButton.dataset.state = "installed";
  installAppButton.hidden = false;
  installAppButton.disabled = true;
  installAppButton.setAttribute("aria-label", "Music app installed");
  installAppButton.title = "Music app installed";
  installAppButton.classList.remove("update-ready");
  installAppButton.classList.add("installed");
  installAppButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11m0 0 4-4m-4 4-4-4M5 17v3h14v-3"/></svg>';
}
