import { useEffect, useState, type FormEvent } from "react";
import { request } from "../api";

type ChurchOption = {
  name: string;
  slug: string;
  logo_url: string;
};

type AuthPageProps = {
  page: string;
  busy: boolean;
  error: string;
  notice: string;
  navigate: (path: string, section?: string) => void;
  submitAuth: (event: FormEvent<HTMLFormElement>) => void;
};

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      <path d="M12 14v3" />
    </svg>
  );
}

function EyeIcon({ hidden }: { hidden: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.5" />
      {hidden && <path d="M3 21 21 3" />}
    </svg>
  );
}

export function AuthPage({ page, busy, error, notice, navigate, submitAuth }: AuthPageProps) {
  const signup = page === "/auth/signup";
  const resetRequest = page === "/auth/reset-request";
  const resetConfirm = page.startsWith("/auth/reset-password/");
  const quotes = [
    { text: "I can do all things through Christ who strengthens me.", reference: "Philippians 4:13" },
    { text: "The Lord is my shepherd; I shall not want.", reference: "Psalm 23:1" },
    { text: "Be strong and courageous. Do not be afraid.", reference: "Joshua 1:9" },
    { text: "Where two or three gather in my name, there am I with them.", reference: "Matthew 18:20" },
    { text: "Trust in the Lord with all your heart and lean not on your own understanding.", reference: "Proverbs 3:5" },
    { text: "Cast all your anxiety on him because he cares for you.", reference: "1 Peter 5:7" },
    { text: "The Lord will fight for you; you need only to be still.", reference: "Exodus 14:14" },
    { text: "Peace I leave with you; my peace I give you.", reference: "John 14:27" },
    { text: "This is the day the Lord has made; let us rejoice and be glad.", reference: "Psalm 118:24" },
    { text: "Commit your work to the Lord, and your plans will be established.", reference: "Proverbs 16:3" },
  ];
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [churches, setChurches] = useState<ChurchOption[]>([]);
  const [churchesError, setChurchesError] = useState("");

  useEffect(() => {
    const timer = window.setInterval(() => setQuoteIndex((index) => (index + 1) % quotes.length), 6000);
    return () => window.clearInterval(timer);
  }, [quotes.length]);

  useEffect(() => {
    let active = true;
    request<{ churches: ChurchOption[] }>("/api/churches")
      .then((result) => {
        if (active) setChurches(result.data?.churches ?? []);
      })
      .catch((cause: unknown) => {
        if (active) setChurchesError(cause instanceof Error ? cause.message : "Unable to load churches.");
      });
    return () => { active = false; };
  }, []);

  const quote = quotes[quoteIndex];

  return (
    <main className="auth-page">
      <section className="auth-shell">
        <aside className="auth-story-panel">
          <div className="auth-story-glow" />
          <a className="auth-logo-lockup" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>
            <img src="/images/cop-agona-logo.jpg" alt="Church community" />
            <span><strong>Church community</strong></span>
          </a>
          <div className="auth-scripture" key={quote.reference}>
            <span className="auth-scripture-mark">“</span>
            <blockquote>{quote.text}</blockquote>
            <cite>{quote.reference}</cite>
          </div>
          <div className="auth-story-footer">
            <span>Faith</span><i /><span>Community</span><i /><span>Growth</span>
          </div>
        </aside>

        <div className="auth-form-panel">
          <form className="auth-card" onSubmit={submitAuth}>
            <div className="auth-mobile-brand">
              <img src="/images/cop-agona-logo.jpg" alt="Church community" />
              <span>Church community</span>
            </div>

            {!resetRequest && !resetConfirm && (
              <div className="auth-mode-toggle" aria-label="Choose account mode">
                <button type="button" className={!signup ? "active" : ""} onClick={() => navigate("/auth/login")}>Sign in</button>
                <button type="button" className={signup ? "active" : ""} onClick={() => navigate("/auth/signup")}>Sign up</button>
              </div>
            )}

            <div className="auth-heading">
              <p className="eyebrow">CHURCH COMMUNITY</p>
              <h1>{resetRequest ? "Reset your password" : resetConfirm ? "Choose a new password" : signup ? "Create your account" : "Welcome back"}</h1>
              <p>{resetRequest ? "Enter your email and we’ll send you a reset link." : resetConfirm ? "Set a strong new password for your account." : signup ? "Join your church community and stay connected." : "Sign in to continue to your church community."}</p>
            </div>

            {!resetRequest && !resetConfirm && <label>Your church<select name="church_slug" required defaultValue=""><option value="" disabled>{churches.length ? "Choose your church" : "No churches available"}</option>{churches.map((church) => <option key={church.slug} value={church.slug}>{church.name}</option>)}</select></label>}
            {signup && <label>Username<div className="auth-input-wrap"><span>@</span><input name="username" required minLength={3} maxLength={30} autoComplete="username" placeholder="your.username" /></div></label>}
            {resetRequest
              ? <label>Email address<div className="auth-input-wrap"><span>✉</span><input name="email" required type="email" autoComplete="email" placeholder="you@example.com" /></div></label>
              : !resetConfirm
                ? <label>{signup ? "Email address" : "Email or username"}<div className="auth-input-wrap"><span>{signup ? "✉" : "@"}</span><input name={signup ? "email" : "identifier"} required type={signup ? "email" : "text"} autoComplete={signup ? "email" : "username"} placeholder={signup ? "you@example.com" : "email or username"} /></div></label>
                : null}
            {!resetRequest && <label>{resetConfirm ? "New password" : "Password"}<div className="auth-input-wrap"><span className="auth-field-icon"><LockIcon /></span><input name="password" required minLength={8} type={showPassword ? "text" : "password"} autoComplete={resetConfirm ? "new-password" : "current-password"} placeholder="••••••••" /><button type="button" className="auth-reveal-button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}><EyeIcon hidden={showPassword} /></button></div></label>}
            {(signup || resetConfirm) && <label>Confirm password<div className="auth-input-wrap"><span className="auth-field-icon"><LockIcon /></span><input name="confirm" required minLength={8} type={showConfirmPassword ? "text" : "password"} autoComplete="new-password" placeholder="••••••••" /><button type="button" className="auth-reveal-button" aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"} aria-pressed={showConfirmPassword} onClick={() => setShowConfirmPassword((visible) => !visible)}><EyeIcon hidden={showConfirmPassword} /></button></div></label>}

            {(error || churchesError) && <p className="error" role="alert">{error || churchesError}</p>}
            {notice && <p className="success" role="status">{notice}</p>}

            <button className="primary-button auth-submit" disabled={busy}>{busy ? "Please wait…" : resetRequest ? "Send reset link" : resetConfirm ? "Update password" : signup ? "Create account" : "Sign in"}</button>

            <div className="auth-footer">
              {!resetRequest && !resetConfirm && !signup && (
                <button type="button" className="text-button auth-forgot" onClick={() => navigate("/auth/reset-request")}>Forgot password?</button>
              )}
              {resetRequest || resetConfirm ? (
                <button type="button" className="text-button auth-account-switch" onClick={() => navigate("/auth/login")}>Back to sign in</button>
              ) : (
                <p className="auth-account-switch">
                  {signup ? "Already have an account?" : "New to the community?"}{" "}
                  <button type="button" className="text-button" onClick={() => navigate(signup ? "/auth/login" : "/auth/signup")}>{signup ? "Sign in" : "Create account"}</button>
                </p>
              )}
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}

export function WelcomePage({ navigate, error }: { navigate: (path: string) => void; error: string }) {
  return (
    <main className="welcome-page">
      <section className="welcome-card">
        <span className="brand brand-large"><img src="/images/cop-agona-logo.jpg" alt="Church community" /></span>
        <p className="eyebrow">CHURCH COMMUNITY</p>
        <h1>A community growing together.</h1>
        <p>Connect with your church, share moments, and stay close to what matters.</p>
        <div className="welcome-actions">
          <button className="primary-button" onClick={() => navigate("/auth/login")}>Sign in</button>
          <button className="secondary-button" onClick={() => navigate("/auth/signup")}>Create account</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    </main>
  );
}
