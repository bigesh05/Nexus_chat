"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

type Props = {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  file: File | null;
  // Receives picked, pasted or dropped files; the page checks type and size.
  onFiles: (files: FileList | File[] | null) => void;
  onRemoveFile: () => void;
  isSending: boolean;
  placeholder: string;
  error?: string;
};

const MAX_TEXTAREA_PX = 160;

// Phones have no Shift key handy, so there Enter adds a new line and the button sends.
const enterSends = () =>
  typeof window !== "undefined" && !window.matchMedia("(pointer: coarse)").matches;

export default function ChatComposer({ value, onChange, onSend, file, onFiles, onRemoveFile, isSending, placeholder, error }: Props) {
  const inputId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Grow with the text, up to a limit.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_PX)}px`;
  }, [value]);

  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const canSend = !isSending && (!!value.trim() || !!file);

  return (
    <div
      className={`p-3 md:p-6 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-t border-gray-200 dark:border-slate-800 shadow-lg z-10 w-full ${
        isDragging ? "ring-2 ring-inset ring-indigo-500" : ""
      }`}
      onDragOver={(event) => {
        if (Array.from(event.dataTransfer.types).includes("Files")) {
          event.preventDefault();
          setIsDragging(true);
        }
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsDragging(false);
        onFiles(event.dataTransfer.files);
      }}
    >
      {file && previewUrl && (
        <div className="mb-2 flex items-center gap-3 px-2">
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
            <img src={previewUrl} alt="Image to send" className="h-16 w-16 object-cover rounded-xl border border-gray-200 dark:border-slate-700" />
            <button
              type="button"
              onClick={onRemoveFile}
              aria-label="Remove image"
              className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-gray-800 text-white text-xs flex items-center justify-center shadow hover:bg-red-600"
            >
              ✕
            </button>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{file.name}</p>
        </div>
      )}

      <div className="max-w-full mx-auto flex items-end gap-2 bg-gray-100 dark:bg-slate-800 p-1.5 rounded-3xl border border-gray-200 dark:border-slate-700 focus-within:ring-2 focus-within:ring-indigo-500/50 transition-all">
        <input
          type="file"
          accept="image/*"
          id={inputId}
          className="hidden"
          onChange={(event) => {
            onFiles(event.target.files);
            event.target.value = "";
          }}
        />

        <label
          htmlFor={inputId}
          className="p-3 text-gray-500 hover:text-indigo-500 transition-colors rounded-full hover:bg-gray-200 dark:hover:bg-slate-700 cursor-pointer"
          aria-label="Attach image"
          title="Attach image"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" /></svg>
        </label>

        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="flex-1 resize-none bg-transparent px-3 py-3 focus:outline-none text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 text-base md:text-sm leading-snug"
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && enterSends()) {
              event.preventDefault();
              if (canSend) onSend();
            }
          }}
          onPaste={(event) => {
            const images = Array.from(event.clipboardData.files).filter((item) => item.type.startsWith("image/"));
            if (images.length > 0) {
              event.preventDefault();
              onFiles(images);
            }
          }}
        />

        <button
          type="button"
          onClick={onSend}
          disabled={!canSend}
          aria-label={isSending ? "Sending" : "Send message"}
          className="p-3 bg-indigo-500 text-white rounded-full hover:bg-indigo-600 transition disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
        >
          {isSending ? (
            <span className="block w-5 h-5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
          ) : (
            <svg className="w-5 h-5 rotate-90" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19V6m0 0l-5 5m5-5l5 5" /></svg>
          )}
        </button>
      </div>

      <p className="hidden md:block mt-1.5 px-4 text-[11px] text-gray-400 dark:text-gray-500">
        Enter to send, Shift + Enter for a new line. You can paste or drop an image.
      </p>

      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400 px-4">
          {error}
        </p>
      )}
    </div>
  );
}
