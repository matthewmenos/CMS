import { useEffect, useMemo, useState, type FormEvent } from "react";
import { request } from "../api";

const memoryVerses = [
  { reference: "John 3:16", text: "For God so loved the world that he gave his one and only Son, that whoever believes in him shall not perish but have eternal life." },
  { reference: "Philippians 4:13", text: "I can do all things through Christ who strengthens me." },
  { reference: "Psalm 23:1", text: "The Lord is my shepherd, I lack nothing." },
  { reference: "Romans 8:28", text: "And we know that in all things God works for the good of those who love him, who have been called according to his purpose." },
  { reference: "Joshua 1:9", text: "Be strong and courageous. Do not be afraid; do not be discouraged, for the Lord your God will be with you wherever you go." },
  { reference: "Isaiah 41:10", text: "So do not fear, for I am with you; do not be dismayed, for I am your God." },
  { reference: "Matthew 11:28", text: "Come to me, all you who are weary and burdened, and I will give you rest." },
  { reference: "Proverbs 3:5-6", text: "Trust in the Lord with all your heart and lean not on your own understanding; in all your ways submit to him, and he will make your paths straight." },
  { reference: "Jeremiah 29:11", text: "For I know the plans I have for you, declares the Lord, plans to prosper you and not to harm you, plans to give you hope and a future." },
  { reference: "Psalm 46:10", text: "Be still, and know that I am God." },
  { reference: "2 Timothy 1:7", text: "For the Spirit God gave us does not make us timid, but gives us power, love and self-discipline." },
  { reference: "Hebrews 11:1", text: "Now faith is confidence in what we hope for and assurance about what we do not see." },
  { reference: "Matthew 5:16", text: "Let your light shine before others, that they may see your good deeds and glorify your Father in heaven." },
  { reference: "James 1:5", text: "If any of you lacks wisdom, you should ask God, who gives generously to all without finding fault, and it will be given to you." },
  { reference: "Galatians 5:22-23", text: "But the fruit of the Spirit is love, joy, peace, forbearance, kindness, goodness, faithfulness, gentleness and self-control." },
  { reference: "Romans 12:2", text: "Do not conform to the pattern of this world, but be transformed by the renewing of your mind." },
  { reference: "Psalm 34:8", text: "Taste and see that the Lord is good; blessed is the one who takes refuge in him." },
  { reference: "Colossians 3:23", text: "Whatever you do, work at it with all your heart, as working for the Lord, not for human masters." },
  { reference: "Micah 6:8", text: "Act justly and to love mercy and to walk humbly with your God." },
  { reference: "1 Corinthians 16:14", text: "Do everything in love." },
  { reference: "Psalm 119:105", text: "Your word is a lamp for my feet, a light on my path." },
  { reference: "John 14:6", text: "Jesus answered, I am the way and the truth and the life. No one comes to the Father except through me." },
  { reference: "Romans 5:8", text: "But God demonstrates his own love for us in this: While we were still sinners, Christ died for us." },
  { reference: "Isaiah 40:31", text: "Those who hope in the Lord will renew their strength. They will soar on wings like eagles." },
  { reference: "Matthew 6:33", text: "But seek first his kingdom and his righteousness, and all these things will be given to you as well." },
  { reference: "Ephesians 2:8-9", text: "For it is by grace you have been saved, through faith, and this is not from yourselves, it is the gift of God." },
  { reference: "Psalm 37:4", text: "Take delight in the Lord, and he will give you the desires of your heart." },
  { reference: "Deuteronomy 31:8", text: "The Lord himself goes before you and will be with you; he will never leave you nor forsake you." },
  { reference: "Lamentations 3:22-23", text: "Because of the Lord's great love we are not consumed, for his compassions never fail. They are new every morning." },
  { reference: "Psalm 91:2", text: "I will say of the Lord, He is my refuge and my fortress, my God, in whom I trust." },
  { reference: "Philippians 4:6-7", text: "Do not be anxious about anything, but in every situation present your requests to God. And the peace of God will guard your hearts and minds in Christ Jesus." },
  { reference: "Proverbs 18:10", text: "The name of the Lord is a fortified tower; the righteous run to it and are safe." },
  { reference: "John 15:5", text: "I am the vine; you are the branches. If you remain in me and I in you, you will bear much fruit." },
  { reference: "Romans 15:13", text: "May the God of hope fill you with all joy and peace as you trust in him." },
  { reference: "1 Corinthians 10:13", text: "God is faithful; he will not let you be tempted beyond what you can bear." },
  { reference: "Psalm 27:1", text: "The Lord is my light and my salvation, whom shall I fear?" },
  { reference: "Matthew 28:20", text: "And surely I am with you always, to the very end of the age." },
  { reference: "1 Thessalonians 5:16-18", text: "Rejoice always, pray continually, give thanks in all circumstances." },
  { reference: "Psalm 19:14", text: "May these words of my mouth and this meditation of my heart be pleasing in your sight, Lord." },
  { reference: "Mark 12:30", text: "Love the Lord your God with all your heart and with all your soul and with all your mind and with all your strength." },
  { reference: "Luke 1:37", text: "For no word from God will ever fail." },
  { reference: "Hebrews 13:8", text: "Jesus Christ is the same yesterday and today and forever." },
  { reference: "Ephesians 4:32", text: "Be kind and compassionate to one another, forgiving each other, just as in Christ God forgave you." },
  { reference: "Psalm 121:1-2", text: "I lift up my eyes to the mountains, where does my help come from? My help comes from the Lord, the Maker of heaven and earth." },
  { reference: "Genesis 1:1", text: "In the beginning God created the heavens and the earth." },
  { reference: "Nehemiah 8:10", text: "The joy of the Lord is your strength." },
  { reference: "1 John 4:19", text: "We love because he first loved us." },
  { reference: "Colossians 3:15", text: "Let the peace of Christ rule in your hearts, since as members of one body you were called to peace." },
  { reference: "Psalm 139:14", text: "I praise you because I am fearfully and wonderfully made." },
  { reference: "Galatians 6:9", text: "Let us not become weary in doing good, for at the proper time we will reap a harvest if we do not give up." },
];

const extendedMemoryReferences = [
  "Genesis 15:1", "Genesis 28:15", "Genesis 50:20", "Exodus 20:12", "Exodus 33:14", "Leviticus 19:18",
  "Numbers 6:24-26", "Deuteronomy 6:5", "Deuteronomy 7:9", "Deuteronomy 10:12", "Deuteronomy 31:6", "Joshua 24:15",
  "Ruth 1:16", "1 Samuel 16:7", "2 Samuel 22:31", "1 Chronicles 16:11", "2 Chronicles 7:14", "Nehemiah 9:17",
  "Job 1:21", "Job 19:25", "Psalm 1:1-3", "Psalm 3:3", "Psalm 4:8", "Psalm 5:3", "Psalm 9:10", "Psalm 16:8",
  "Psalm 18:2", "Psalm 20:7", "Psalm 25:4-5", "Psalm 28:7", "Psalm 29:11", "Psalm 31:24", "Psalm 32:8",
  "Psalm 33:4", "Psalm 34:4", "Psalm 34:17", "Psalm 34:18", "Psalm 37:5", "Psalm 40:8", "Psalm 42:1",
  "Psalm 46:1", "Psalm 51:10", "Psalm 55:22", "Psalm 56:3", "Psalm 62:1", "Psalm 62:8", "Psalm 63:1",
  "Psalm 73:26", "Psalm 84:11", "Psalm 86:5", "Psalm 103:1-5", "Psalm 119:11", "Psalm 119:18", "Psalm 119:32",
  "Psalm 119:50", "Psalm 119:71", "Psalm 119:114", "Psalm 119:133", "Psalm 145:18", "Psalm 147:3", "Psalm 150:6",
  "Proverbs 1:7", "Proverbs 2:6", "Proverbs 3:7", "Proverbs 4:23", "Proverbs 9:10", "Proverbs 10:22", "Proverbs 11:25",
  "Proverbs 14:26", "Proverbs 15:1", "Proverbs 16:9", "Proverbs 17:17", "Proverbs 19:21", "Proverbs 20:22", "Proverbs 21:21",
  "Proverbs 22:6", "Proverbs 27:17", "Proverbs 31:30", "Ecclesiastes 3:1", "Ecclesiastes 4:9-10", "Song of Solomon 2:4",
  "Isaiah 26:3", "Isaiah 33:6", "Isaiah 43:1", "Isaiah 43:2", "Isaiah 44:22", "Isaiah 55:6", "Isaiah 55:8-9",
  "Isaiah 58:11", "Isaiah 61:1", "Jeremiah 17:7", "Jeremiah 33:3", "Ezekiel 36:26", "Daniel 2:20", "Daniel 6:27",
  "Hosea 6:3", "Joel 2:25", "Amos 5:24", "Micah 7:7", "Habakkuk 2:20", "Zephaniah 3:17", "Zechariah 4:6",
  "Malachi 3:10", "Matthew 4:4", "Matthew 5:3-10", "Matthew 5:14", "Matthew 6:10", "Matthew 7:7", "Matthew 7:12",
  "Matthew 7:24", "Matthew 10:29-31", "Matthew 11:29", "Matthew 16:24", "Matthew 18:20", "Matthew 19:26", "Matthew 22:37-39",
  "Matthew 25:40", "Mark 1:15", "Mark 10:27", "Luke 6:31", "Luke 9:23", "Luke 12:32", "Luke 18:27",
  "Luke 21:33", "Luke 24:32", "John 1:1", "John 1:12", "John 1:14", "John 4:24", "John 6:35", "John 8:12",
  "John 10:10", "John 10:27-28", "John 11:25", "John 13:34-35", "John 14:1", "John 14:23", "John 15:12",
  "John 16:33", "John 17:3", "Acts 1:8", "Acts 4:12", "Acts 16:31", "Acts 20:35", "Romans 1:16", "Romans 3:23",
  "Romans 5:1", "Romans 6:23", "Romans 8:1", "Romans 8:18", "Romans 8:31", "Romans 8:38-39", "Romans 10:9",
  "Romans 10:17", "Romans 12:1", "Romans 12:12", "Romans 12:21", "Romans 13:10", "1 Corinthians 6:19-20", "1 Corinthians 13:4-7",
  "1 Corinthians 13:13", "1 Corinthians 15:58", "2 Corinthians 4:18", "2 Corinthians 5:7", "2 Corinthians 5:17",
  "2 Corinthians 9:7", "Galatians 2:20", "Galatians 5:1", "Galatians 5:25", "Ephesians 3:20", "Ephesians 4:2",
  "Ephesians 5:1", "Ephesians 6:10", "Ephesians 6:11", "Philippians 1:6", "Philippians 2:3", "Philippians 2:4",
  "Philippians 3:13-14", "Colossians 1:16", "Colossians 3:2", "Colossians 3:16", "Colossians 3:17", "1 Thessalonians 5:11",
  "2 Thessalonians 3:3", "1 Timothy 4:12", "2 Timothy 2:15", "2 Timothy 3:16-17", "Titus 2:11", "Hebrews 4:12",
  "Hebrews 4:16", "Hebrews 10:23", "Hebrews 12:1-2", "James 1:19", "James 1:22", "James 3:17", "James 4:7",
  "James 4:10", "1 Peter 1:3", "1 Peter 2:9", "1 Peter 3:15", "1 Peter 4:10", "1 Peter 5:8", "2 Peter 1:3",
  "2 Peter 3:9", "1 John 1:7", "1 John 1:9", "1 John 3:16", "1 John 4:7", "1 John 4:18", "1 John 5:14",
  "2 John 1:6", "Jude 1:24", "Revelation 3:20", "Revelation 4:11", "Revelation 7:12", "Revelation 21:4", "Revelation 22:13"
];

type BibleResult = {
  reference: string;
  text: string;
  translation_name: string;
  verses: Array<{ verse: number; text: string }>;
};

export function BiblePage() {
  const [reference, setReference] = useState("John 3:16");
  const [translation, setTranslation] = useState(() => localStorage.getItem("cop-bible-translation") || "kjv");
  const [loadedMemoryText, setLoadedMemoryText] = useState("");
  const [result, setResult] = useState<BibleResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reminderEnabled, setReminderEnabled] = useState(() => localStorage.getItem("cop-reminder-enabled") === "true");
  const [reminderTime, setReminderTime] = useState(() => localStorage.getItem("cop-reminder-time") || "07:00");
  const [customVerses, setCustomVerses] = useState<Array<{ reference: string; text: string }>>(() => {
    try { return JSON.parse(localStorage.getItem("cop-custom-memory-verses") || "[]") as Array<{ reference: string; text: string }>; }
    catch { return []; }
  });
  const [customReference, setCustomReference] = useState("");
  const [customText, setCustomText] = useState("");
  const [verseOffset, setVerseOffset] = useState(0);
  const [bookmarkStatus, setBookmarkStatus] = useState("");
  const [noteText, setNoteText] = useState("");

  const allMemoryVerses = useMemo(() => {
    const extended = extendedMemoryReferences.map((reference) => ({ reference, text: "" }));
    return [...memoryVerses, ...extended, ...customVerses];
  }, [customVerses]);
  const dailyVerse = useMemo(() => {
    const now = new Date();
    const dayNumber = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
    return allMemoryVerses[((dayNumber + verseOffset) % allMemoryVerses.length + allMemoryVerses.length) % allMemoryVerses.length];
  }, [allMemoryVerses, verseOffset]);

  async function loadReference(value: string) {
    const query = value.trim();
    if (!query) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`https://bible-api.com/${encodeURIComponent(query)}?translation=${translation}`);
      if (!response.ok) throw new Error("The passage could not be found.");
      const data = await response.json() as BibleResult;
      setResult(data);
    } catch (requestError) {
      setResult(null);
      setError(requestError instanceof Error ? requestError.message : "Unable to load the passage.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    localStorage.setItem("cop-bible-translation", translation);
    void loadReference(reference);
  }, [translation]);

  useEffect(() => {
    if (dailyVerse.text) {
      setLoadedMemoryText(dailyVerse.text);
      return;
    }
    const controller = new AbortController();
    void fetch(`https://bible-api.com/${encodeURIComponent(dailyVerse.reference)}?translation=${translation}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("Memory verse unavailable")))
      .then((data: BibleResult) => setLoadedMemoryText(data.text.trim()))
      .catch(() => setLoadedMemoryText("Verse text unavailable. Open the passage in the Bible reader."));
    return () => controller.abort();
  }, [dailyVerse, translation]);

  useEffect(() => {
    localStorage.setItem("cop-reminder-enabled", String(reminderEnabled));
    localStorage.setItem("cop-reminder-time", reminderTime);
    if (!reminderEnabled) return;

    const timer = window.setInterval(() => {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      const now = new Date();
      const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      const reminderKey = `${now.toISOString().slice(0, 10)}-${reminderTime}`;
      const lastReminder = localStorage.getItem("cop-reminder-last");
      if (currentTime === reminderTime && lastReminder !== reminderKey) {
        new Notification("Daily Bible reminder", {
          body: `${dailyVerse.reference} - ${dailyVerse.text}`,
          tag: "cop-daily-memory-verse",
        });
        localStorage.setItem("cop-reminder-last", reminderKey);
      }
    }, 30_000);

    return () => window.clearInterval(timer);
  }, [reminderEnabled, reminderTime, dailyVerse]);

  async function enableReminder() {
    if (!("Notification" in window)) {
      setError("Notifications are not supported by this browser.");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === "granted") setReminderEnabled(true);
    else setError("Notification permission is needed for daily reminders.");
  }

  function submitReference(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadReference(reference);
  }

  async function saveBookmark() {
    if (!result) return;
    try {
      await request("/api/bible/bookmarks", { method: "POST", body: JSON.stringify({ reference: result.reference, translation, verse_text: result.text, note: noteText }) });
      setBookmarkStatus("Bookmark saved");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save bookmark."); }
  }

  async function saveNote() {
    if (!result || !noteText.trim()) return;
    try {
      await request("/api/bible/notes", { method: "POST", body: JSON.stringify({ reference: result.reference, translation, body: noteText }) });
      setBookmarkStatus("Study note saved");
      setNoteText("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save study note."); }
  }

  function addMemoryVerse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const referenceValue = customReference.trim();
    const textValue = customText.trim();
    if (!referenceValue || !textValue) return;
    const nextVerses = [{ reference: referenceValue, text: textValue }, ...customVerses];
    setCustomVerses(nextVerses);
    localStorage.setItem("cop-custom-memory-verses", JSON.stringify(nextVerses));
    setCustomReference("");
    setCustomText("");
  }

  return (
    <section className="bible-layout">
      <div className="bible-reader">
        <form className="bible-search" onSubmit={submitReference}>
          <div className="bible-search-fields">
            <label htmlFor="bible-reference">Bible passage<input id="bible-reference" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Try Psalm 23 or Romans 8:28" /></label>
            <label htmlFor="bible-translation">Translation
              <select id="bible-translation" value={translation} onChange={(event) => setTranslation(event.target.value)}>
                <option value="kjv">King James Version (KJV)</option>
                <option value="web">World English Bible (WEB)</option>
                <option value="asv">American Standard Version (ASV)</option>
                <option value="bbe">Bible in Basic English (BBE)</option>
                <option value="ylt">Young's Literal Translation (YLT)</option>
                <option value="darby">Darby Bible (DARBY)</option>
                <option value="oeb-us">Open English Bible (OEB-US)</option>
              </select>
            </label>
            <button className="primary-button" disabled={loading}>{loading ? "Opening…" : "Read"}</button>
          </div>
        </form>

        {error && <p className="error" role="alert">{error}</p>}
        {result && (
          <article className="bible-passage">
            <header>
              <p className="eyebrow">{result.translation_name || "King James Version"}</p>
              <h2>{result.reference}</h2>
            </header>
            <div className="bible-verses">
              {result.verses.map((verse) => (
                <p key={verse.verse}><span>{verse.verse}</span>{verse.text.trim()}</p>
              ))}
            </div>
            <div className="bible-study-actions">
              <textarea aria-label="Bible study note" value={noteText} onChange={(event) => setNoteText(event.target.value)} placeholder="Write a private study note or bookmark note" rows={3} />
              <div><button type="button" className="secondary-button" onClick={() => void saveBookmark()}>Bookmark passage</button><button type="button" className="primary-button" onClick={() => void saveNote()} disabled={!noteText.trim()}>Save note</button></div>
              {bookmarkStatus && <small role="status">{bookmarkStatus}</small>}
            </div>
          </article>
        )}
      </div>

      <aside className="devotion-column">
        <article className="daily-verse-card">
          <p className="eyebrow">MEMORY VERSE</p>
          <blockquote>“{loadedMemoryText || "Loading this memory verse…"}”</blockquote>
          <cite>{dailyVerse.reference}</cite>
          <button type="button" className="memory-next-button" onClick={() => setVerseOffset((offset) => offset + 1)}>Next verse</button>
        </article>

        <form className="memory-verse-form" onSubmit={addMemoryVerse}>
          <p className="eyebrow">YOUR MEMORY VERSES</p>
          <h2>Add a verse</h2>
          <label htmlFor="memory-reference">Reference</label>
          <input id="memory-reference" value={customReference} onChange={(event) => setCustomReference(event.target.value)} placeholder="John 3:16" required />
          <label htmlFor="memory-text">Verse text</label>
          <textarea id="memory-text" value={customText} onChange={(event) => setCustomText(event.target.value)} placeholder="Type the verse you want to remember" rows={3} required />
          <button className="secondary-button">Add memory verse</button>
        </form>

        <section className="reminder-card">
          <div><p className="eyebrow">DAILY REMINDER</p><h2>Devotion reminder</h2></div>
          <label htmlFor="reminder-time">Reminder time</label>
          <input id="reminder-time" type="time" value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} />
          {reminderEnabled ? (
            <button type="button" className="secondary-button" onClick={() => setReminderEnabled(false)}>Turn reminder off</button>
          ) : (
            <button type="button" className="primary-button" onClick={() => void enableReminder()}>Enable reminder</button>
          )}
          <small>Browser notifications work while the app is open or running in a supported browser.</small>
        </section>
      </aside>
    </section>
  );
}
