import { useEffect, useState, type FormEvent } from "react";
import { request } from "../api";

const books = [
  ["Genesis", 50], ["Exodus", 40], ["Leviticus", 27], ["Numbers", 36], ["Deuteronomy", 34],
  ["Joshua", 24], ["Judges", 21], ["Ruth", 4], ["1 Samuel", 31], ["2 Samuel", 24],
  ["1 Kings", 22], ["2 Kings", 25], ["1 Chronicles", 29], ["2 Chronicles", 36], ["Ezra", 10],
  ["Nehemiah", 13], ["Esther", 10], ["Job", 42], ["Psalm", 150], ["Proverbs", 31],
  ["Ecclesiastes", 12], ["Song of Solomon", 8], ["Isaiah", 66], ["Jeremiah", 52],
  ["Lamentations", 5], ["Ezekiel", 48], ["Daniel", 12], ["Hosea", 14], ["Joel", 3],
  ["Amos", 9], ["Obadiah", 1], ["Jonah", 4], ["Micah", 7], ["Nahum", 3],
  ["Habakkuk", 3], ["Zephaniah", 3], ["Haggai", 2], ["Zechariah", 14], ["Malachi", 4],
  ["Matthew", 28], ["Mark", 16], ["Luke", 24], ["John", 21], ["Acts", 28],
  ["Romans", 16], ["1 Corinthians", 16], ["2 Corinthians", 13], ["Galatians", 6],
  ["Ephesians", 6], ["Philippians", 4], ["Colossians", 4], ["1 Thessalonians", 5],
  ["2 Thessalonians", 3], ["1 Timothy", 6], ["2 Timothy", 4], ["Titus", 3], ["Philemon", 1],
  ["Hebrews", 13], ["James", 5], ["1 Peter", 5], ["2 Peter", 3], ["1 John", 5],
  ["2 John", 1], ["3 John", 1], ["Jude", 1], ["Revelation", 22],
] as const;

const translations = [
  ["kjv", "King James Version (KJV)"],
  ["web", "World English Bible (WEB)"],
  ["asv", "American Standard Version (ASV)"],
  ["bbe", "Bible in Basic English (BBE)"],
  ["ylt", "Young's Literal Translation (YLT)"],
  ["darby", "Darby Bible (DARBY)"],
  ["oeb-us", "Open English Bible (OEB-US)"],
] as const;

type BiblePassage = {
  reference: string;
  text: string;
  translation_name: string;
  verses: Array<{ verse: number; text: string }>;
};
type SavedItem = { id: number; reference: string; translation: string; verse_text?: string; body?: string; note?: string };
type DailyVerse = { reference: string; text: string };
type BibleTab = "read" | "bookmarks" | "notes";

export function BiblePage() {
  const [book, setBook] = useState("John");
  const [chapter, setChapter] = useState(3);
  const [reference, setReference] = useState("John 3");
  const [translation, setTranslation] = useState(() => localStorage.getItem("cop-bible-translation") || "kjv");
  const [passage, setPassage] = useState<BiblePassage | null>(null);
  const [dailyVerse, setDailyVerse] = useState<DailyVerse | null>(null);
  const [bookmarks, setBookmarks] = useState<SavedItem[]>([]);
  const [notes, setNotes] = useState<SavedItem[]>([]);
  const [tab, setTab] = useState<BibleTab>("read");
  const [noteText, setNoteText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");

  async function loadPassage(query: string, version = translation) {
    const trimmed = query.trim();
    if (!trimmed) {
      setError("Enter a Bible reference, such as Psalm 23 or John 3:16.");
      return;
    }
    setLoading(true);
    setError("");
    setSavedMessage("");
    try {
      const params = new URLSearchParams({ reference: trimmed, translation: version });
      const result = await request<BiblePassage>(`/api/bible/passage?${params.toString()}`);
      if (!result.data?.verses?.length) throw new Error("The Bible service returned no verses for that passage.");
      setPassage(result.data);
      setReference(result.data.reference);
      const parsed = result.data.reference.match(/^(.+?)\s+(\d+)/);
      const matchingBook = parsed && books.find(([name]) => name.toLowerCase() === parsed[1].toLowerCase());
      if (matchingBook && parsed) {
        setBook(matchingBook[0]);
        setChapter(Math.min(Number(parsed[2]), matchingBook[1]));
      }
    } catch (cause) {
      setPassage(null);
      setError(cause instanceof Error ? cause.message : "Unable to load this passage.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    localStorage.setItem("cop-bible-translation", translation);
    void loadPassage(reference, translation);
  }, [translation]);

  useEffect(() => {
    request<DailyVerse>("/api/bible/verse")
      .then((result) => {
        if (result.data) setDailyVerse(result.data);
      })
      .catch((cause: Error) => setError(cause.message));
    request<SavedItem[]>("/api/bible/bookmarks")
      .then((result) => setBookmarks(result.data ?? []))
      .catch((cause: Error) => setError(cause.message));
    request<SavedItem[]>("/api/bible/notes")
      .then((result) => setNotes(result.data ?? []))
      .catch((cause: Error) => setError(cause.message));
  }, []);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadPassage(reference);
  }

  function selectBook(value: string) {
    setBook(value);
    setChapter(1);
    const nextReference = `${value} 1`;
    setReference(nextReference);
    void loadPassage(nextReference);
  }

  function selectChapter(value: number) {
    setChapter(value);
    const nextReference = `${book} ${value}`;
    setReference(nextReference);
    void loadPassage(nextReference);
  }

  function moveChapter(direction: -1 | 1) {
    const currentBookIndex = books.findIndex(([name]) => name === book);
    const chapterCount = books[currentBookIndex][1];
    if (chapter + direction >= 1 && chapter + direction <= chapterCount) {
      selectChapter(chapter + direction);
    } else {
      const nextBook = books[currentBookIndex + direction];
      if (nextBook) selectBook(nextBook[0]);
    }
  }

  async function saveBookmark() {
    if (!passage) return;
    setError("");
    try {
      const result = await request<SavedItem>("/api/bible/bookmarks", {
        method: "POST",
        body: JSON.stringify({ reference: passage.reference, translation, verse_text: passage.text, note: noteText }),
      });
      if (result.data) setBookmarks((items) => [result.data!, ...items.filter((item) => item.id !== result.data!.id)]);
      setSavedMessage("Passage bookmarked.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this bookmark.");
    }
  }

  async function saveNote() {
    if (!passage || !noteText.trim()) return;
    setError("");
    try {
      const result = await request<SavedItem>("/api/bible/notes", {
        method: "POST",
        body: JSON.stringify({ reference: passage.reference, translation, body: noteText }),
      });
      if (result.data) setNotes((items) => [result.data!, ...items]);
      setNoteText("");
      setSavedMessage("Study note saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this note.");
    }
  }

  return (
    <section className="bible-app">
      <header className="bible-app-heading">
        <div><p className="eyebrow">SCRIPTURE FOR EVERY DAY</p><h2>Read the Bible</h2></div>
        <nav className="bible-app-tabs" aria-label="Bible sections">
          {(["read", "bookmarks", "notes"] as const).map((item) => (
            <button type="button" className={tab === item ? "active" : ""} aria-pressed={tab === item} key={item} onClick={() => setTab(item)}>
              {item === "read" ? "Read" : item === "bookmarks" ? "Bookmarks" : "My notes"}
            </button>
          ))}
        </nav>
      </header>

      {dailyVerse && <article className="daily-verse-card">
        <p className="eyebrow">VERSE OF THE DAY</p>
        <blockquote>“{dailyVerse.text}”</blockquote>
        <button type="button" className="text-button" onClick={() => { setTab("read"); setReference(dailyVerse.reference); void loadPassage(dailyVerse.reference); }}>{dailyVerse.reference} <span aria-hidden="true">→</span></button>
      </article>}

      {tab === "read" && <>
        <form className="bible-controls" onSubmit={submitSearch}>
          <label>Book
            <select value={book} onChange={(event) => selectBook(event.target.value)}>
              {books.map(([name]) => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label>Chapter
            <select value={chapter} onChange={(event) => selectChapter(Number(event.target.value))}>
              {Array.from({ length: books.find(([name]) => name === book)?.[1] ?? 1 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
            </select>
          </label>
          <label>Translation
            <select value={translation} onChange={(event) => setTranslation(event.target.value)}>
              {translations.map(([value, name]) => <option value={value} key={value}>{name}</option>)}
            </select>
          </label>
          <button type="submit" className="primary-button" disabled={loading}>{loading ? "Opening…" : "Open passage"}</button>
          <label className="bible-reference-label">Search a reference
            <div className="bible-passage-search">
              <input aria-label="Bible reference" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="e.g. Romans 8:28" />
              <button type="submit" className="secondary-button" disabled={loading}>Go</button>
            </div>
          </label>
        </form>

        {error && <p className="error" role="alert">{error}</p>}
        {passage && <article className="bible-passage">
          <header><div><p className="eyebrow">{passage.translation_name || "Bible passage"}</p><h2>{passage.reference}</h2></div>
            <div className="bible-chapter-actions">
              <button type="button" className="secondary-button" onClick={() => moveChapter(-1)} aria-label="Previous chapter">←</button>
              <button type="button" className="secondary-button" onClick={() => moveChapter(1)} aria-label="Next chapter">→</button>
            </div>
          </header>
          <div className="bible-verses">{passage.verses.map((verse) => (
            <p key={verse.verse}><span className="bible-verse-number">{verse.verse}</span><span>{verse.text.trim()}</span></p>
          ))}</div>
          <div className="bible-reader-actions">
            <button type="button" className="secondary-button" onClick={() => void saveBookmark()}>Bookmark passage</button>
            <button type="button" className="secondary-button" onClick={() => window.print()}>Print passage</button>
          </div>
        </article>}
        {passage && <section className="bible-study-actions">
          <label htmlFor="bible-note">Personal study note <span>Private to your account</span></label>
          <textarea id="bible-note" value={noteText} onChange={(event) => setNoteText(event.target.value)} placeholder="Write a reflection or note for this passage…" rows={3} />
          <div><button type="button" className="primary-button" disabled={!noteText.trim()} onClick={() => void saveNote()}>Save note</button></div>
        </section>}
        {savedMessage && <p className="success-message" role="status">{savedMessage}</p>}
      </>}

      {tab === "bookmarks" && <section className="bible-saved-list" aria-label="Saved Bible bookmarks">
        {bookmarks.length ? bookmarks.map((item) => <article className="bible-saved-item" key={item.id}>
          <button type="button" className="text-button" onClick={() => { setTab("read"); setTranslation(item.translation); setReference(item.reference); void loadPassage(item.reference, item.translation); }}><strong>{item.reference}</strong> · {item.translation.toUpperCase()}</button>
          {item.verse_text && <p>{item.verse_text}</p>}{item.note && <small>{item.note}</small>}
        </article>) : <div className="empty-state"><h2>No bookmarks yet</h2><p>Save a passage while reading to keep it here.</p></div>}
      </section>}

      {tab === "notes" && <section className="bible-saved-list" aria-label="Saved Bible study notes">
        {notes.length ? notes.map((item) => <article className="bible-saved-item" key={item.id}>
          <button type="button" className="text-button" onClick={() => { setTab("read"); setTranslation(item.translation); setReference(item.reference); void loadPassage(item.reference, item.translation); }}><strong>{item.reference}</strong> · {item.translation.toUpperCase()}</button>
          <p>{item.body}</p>
        </article>) : <div className="empty-state"><h2>No study notes yet</h2><p>Add a private note from a passage as you read.</p></div>}
      </section>}
    </section>
  );
}
