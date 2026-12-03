import { useMemo, type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { OPENS_IN_NEW_TAB } from '../lib/copy';
import { parseAssistantMarkdown, type Block, type Inline } from '../lib/markdown';

function renderInline(nodes: readonly Inline[]): ReactNode[] {
  return nodes.map((node, i) => {
    switch (node.type) {
      case 'text':
        return node.text;
      case 'code':
        return (
          <code key={i} className="rounded-control bg-bone px-1 text-sm">
            {node.text}
          </code>
        );
      case 'strong':
        return <strong key={i}>{renderInline(node.children)}</strong>;
      case 'em':
        return <em key={i}>{renderInline(node.children)}</em>;
      case 'link':
        return (
          <a
            key={i}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-spruce underline underline-offset-2 hover:text-spruce-hover"
          >
            {renderInline(node.children)}
            <span className="sr-only"> {OPENS_IN_NEW_TAB}</span>
          </a>
        );
    }
  });
}

function renderBlock(block: Block, i: number): ReactNode {
  if (block.type === 'paragraph') {
    return (
      <p key={i}>
        {block.lines.map((line, j) => (
          <LineBreak key={j} first={j === 0}>
            {renderInline(line)}
          </LineBreak>
        ))}
      </p>
    );
  }
  const List = block.ordered ? 'ol' : 'ul';
  return (
    <List
      key={i}
      className={cn('flex flex-col gap-1 pl-6', block.ordered ? 'list-decimal' : 'list-disc')}
    >
      {block.items.map((item, j) => (
        <li key={j}>{renderInline(item)}</li>
      ))}
    </List>
  );
}

function LineBreak({ first, children }: { readonly first: boolean; readonly children: ReactNode }) {
  return (
    <>
      {first ? null : <br />}
      {children}
    </>
  );
}

export interface AssistantTextProps {
  readonly text: string;
  readonly className?: string;
}

/**
 * An assistant answer through the allowlist (research R6): the text is parsed into a tiny tree and
 * rendered as React elements, so it can never become markup. Links open in a new tab, say so to
 * assistive technology, and are only ever absolute `http(s)`.
 */
export function AssistantText({ text, className }: AssistantTextProps) {
  const blocks = useMemo(() => parseAssistantMarkdown(text), [text]);
  return (
    <div className={cn('flex max-w-prose flex-col gap-3 break-words text-ink', className)}>
      {blocks.map(renderBlock)}
    </div>
  );
}
