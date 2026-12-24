/** Copies text, also where the modern clipboard is missing or refused (older phones, in-app browsers). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const el = document.createElement('textarea');
    el.value = text;
    el.readOnly = true;
    el.style.cssText = 'position:fixed;top:0;opacity:0';
    // Behind an open sheet nothing can be selected, so it goes inside.
    (document.querySelector('dialog[open]') ?? document.body).append(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  }
}
