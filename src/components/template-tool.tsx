"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fillTemplate, type TemplateKind } from "@/lib/writing-templates";

type Props = {
  kind: TemplateKind;
  title: string;
  description: string;
  placeholder: string;
  buttonLabel: string;
  /** Shown under the result. */
  tip: string;
};

export function TemplateTool({ kind, title, description, placeholder, buttonLabel, tip }: Props) {
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
    } catch {
      // Clipboard access can be blocked; the text can still be selected by hand.
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <label htmlFor="template-input" className="font-semibold text-[#28251d]">
          {title}
        </label>
        <p className="mt-1 text-sm text-[#7a7974]">{description}</p>
        <textarea
          id="template-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={placeholder}
          rows={5}
          className="mt-4 w-full rounded-xl border border-[#7a7974]/25 bg-[#f7f6f2] px-3 py-2 text-sm outline-none focus:border-[#01696f]"
        />
        <Button
          className="mt-3"
          disabled={!input.trim()}
          onClick={() => {
            setOutput(fillTemplate(kind, input));
            setCopied(false);
          }}
        >
          {buttonLabel}
        </Button>
      </Card>
      {output ? (
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">Your draft</span>
            <Button variant="ghost" onClick={copy}>
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{output}</p>
          <p className="mt-3 text-xs text-[#7a7974]">{tip}</p>
        </Card>
      ) : null}
    </div>
  );
}
