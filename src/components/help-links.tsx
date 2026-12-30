import { Card } from "@/components/ui/card";
import type { HelpLink } from "@/lib/local-content";

export function HelpLinks({ links }: { links: HelpLink[] }) {
  return (
    <div className="space-y-4">
      {links.map((item) => (
        <Card key={item.title}>
          <h3 className="font-semibold">{item.title}</h3>
          <p className="mt-1 text-sm leading-relaxed text-[#7a7974]">{item.detail}</p>
          <a
            href={item.link}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block rounded-xl bg-[#01696f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0c4e54]"
          >
            {item.linkLabel}
          </a>
        </Card>
      ))}
    </div>
  );
}
