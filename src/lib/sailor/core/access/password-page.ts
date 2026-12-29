// The page a locked site shows instead of its own: plain HTML from the hook, so
// it needs no route, script or style of the site's.

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const STYLE = `
  :root { color-scheme: light dark; --line: light-dark(#8a9499, #7c878c); --muted: light-dark(#566268, #a5b0b5); }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100svh; display: grid; place-items: center; padding: 24px;
    font: 16px/1.5 system-ui, sans-serif;
    color: light-dark(#172126, #eef2f3); background: light-dark(#f6f8f8, #12191c); }
  form { width: 100%; max-width: 336px; display: flex; flex-direction: column; gap: 16px; }
  h1 { margin: 0; font-size: 24px; line-height: 1.25; }
  p { margin: 0; color: var(--muted); }
  label { font-weight: 600; font-size: 14px; }
  .field { display: flex; flex-direction: column; gap: 8px; }
  input, button { font: inherit; height: 44px; border-radius: 8px; padding: 0 12px; width: 100%; }
  input { border: 1px solid var(--line); background: light-dark(#fff, #1b2529); color: inherit; }
  button { border: 0; font-weight: 600; cursor: pointer;
    background: light-dark(#172126, #eef2f3); color: light-dark(#fff, #172126); }
  :focus-visible { outline: 3px solid light-dark(#0f766e, #5eead4); outline-offset: 2px; }
  .error { color: light-dark(#b42318, #ffa39b); font-size: 14px; }
`;

export interface PasswordPageText {
  title: string;
  description: string;
  label: string;
  button: string;
}

/** What was wrong with the last try: not the password, or too many tries to check it. */
export type PasswordPageError = 'wrong' | 'too_many';

export interface PasswordPageOptions {
  /** The visitor's language among the admin's, which `text` and `error` are in. */
  lang: string;
  /** Where the form posts `password` and `next`. */
  action: string;
  /** The page asked for, to go back to. */
  next: string;
  text: PasswordPageText;
  /** What was wrong with the last try, if there was one, in the visitor's language. */
  error?: string;
  /** Which error it was, for a page with its own words. Set whenever `error` is. */
  errorCode?: PasswordPageError;
}

/** The same values, safe to put in HTML: `next` holds what the visitor's address says. */
export function escapePasswordPage(options: PasswordPageOptions): PasswordPageOptions {
  const { title, description, label, button } = options.text;
  return {
    lang: escape(options.lang),
    action: escape(options.action),
    next: escape(options.next),
    text: {
      title: escape(title),
      description: escape(description),
      label: escape(label),
      button: escape(button)
    },
    error: options.error && escape(options.error),
    errorCode: options.errorCode
  };
}

/** The built-in page. Takes values already escaped. */
export function renderPasswordPage(options: PasswordPageOptions): string {
  const { lang, action, next, text, error } = options;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${text.title}</title>
<style>${STYLE}</style>
</head>
<body>
<form method="post" action="${action}">
<h1>${text.title}</h1>
<p>${text.description}</p>
<input type="hidden" name="next" value="${next}">
<div class="field">
<label for="password">${text.label}</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus${error ? ' aria-invalid="true" aria-describedby="error"' : ''}>
${error ? `<span class="error" id="error" role="alert">${error}</span>` : ''}
</div>
<button>${text.button}</button>
</form>
</body>
</html>`;
}
