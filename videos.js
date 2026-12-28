// Your own videos, attached to cards. A card with an entry here shows your video's play button,
// and the video plays inside the game's details window in Google Drive's player.
//
// Key   = the game's date (YYYY-MM-DD, as in the card's copy-link ?game= value).
// drive = the video's Google Drive share link, or just its file id.
//         In Drive: right-click the video > Share > General access: "Anyone with the link" > Copy link.
// label = optional badge text, e.g. "My recording" or "Postgame show".
//
// Example:
//   "2024-12-01": { drive: "https://drive.google.com/file/d/FILE_ID/view?usp=sharing", label: "My recording" },
window.MY_VIDEOS = { 
	"2024-12-01": { drive: "https://vidara.to/e/5Gc7olyKv8jE"},
	"2022-01-15": { drive: "https://vkvideo.ru/video_ext.php?oid=-198726317&id=456239502&hash=f0295ea1a904bc93&hd=3"},
};

