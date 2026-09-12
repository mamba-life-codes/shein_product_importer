import { useState } from "react";
import type { FormEvent } from "react";

type ImportFormProps = {
  disabled?: boolean;
  onSubmitUrl: (url: string) => void;
};

export function ImportForm({ disabled = false, onSubmitUrl }: ImportFormProps) {
  const [url, setUrl] = useState("");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = url.trim();
    if (!trimmed || disabled) {
      return;
    }
    onSubmitUrl(trimmed);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex w-full flex-col gap-3 sm:flex-row"
    >
      <label className="sr-only" htmlFor="shein-url">
        Paste SHEIN shared-cart URL
      </label>
      <input
        id="shein-url"
        type="url"
        name="url"
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        placeholder="Paste SHEIN shared-cart URL"
        disabled={disabled}
        className="min-h-12 w-full flex-1 rounded-xl border border-stone-300 bg-white px-4 text-base outline-none ring-stone-400 focus:ring-2 disabled:opacity-60"
      />
      <button
        type="submit"
        disabled={disabled || !url.trim()}
        className="min-h-12 rounded-xl bg-stone-900 px-5 text-sm font-semibold tracking-wide text-white uppercase transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Import Products
      </button>
    </form>
  );
}
