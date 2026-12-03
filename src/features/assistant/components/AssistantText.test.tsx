import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { AssistantText } from './AssistantText';

describe('AssistantText', () => {
  it('should_render_paragraphs_strong_em_code_and_lists_as_elements', async () => {
    const { container } = render(
      <AssistantText
        text={
          'Your **order** is *pending* and `fake-ref`.\nSecond line.\n\n- one\n- two\n\n1. first\n2. second'
        }
      />,
    );
    expect(container.querySelectorAll('p')).toHaveLength(1);
    expect(container.querySelector('p br')).not.toBeNull();
    expect(container.querySelector('strong')).toHaveTextContent('order');
    expect(container.querySelector('em')).toHaveTextContent('pending');
    expect(container.querySelector('code')).toHaveTextContent('fake-ref');
    expect(container.querySelectorAll('ul > li')).toHaveLength(2);
    expect(container.querySelectorAll('ol > li')).toHaveLength(2);
    await expectNoA11yViolations(container);
  });

  it('should_open_links_in_a_new_tab_and_say_so', async () => {
    const { container } = render(
      <AssistantText text="See [the help](https://example.test/help)." />,
    );
    const link = screen.getByRole('link', { name: /^the help\s*\(opens in a new tab\)$/ });
    expect(link).toHaveAttribute('href', 'https://example.test/help');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expectNoA11yViolations(container);
  });

  it('should_show_markup_and_images_as_literal_text', () => {
    const text =
      '<script>alert(1)</script> <img src=x onerror=alert(1)> ![x](https://e.test/y.png)';
    const { container } = render(<AssistantText text={text} />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container).toHaveTextContent(text);
  });

  it('should_render_a_javascript_link_as_text', () => {
    const { container } = render(<AssistantText text="[click](javascript:alert(1))" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(container).toHaveTextContent('[click](javascript:alert(1))');
  });

  it('should_never_set_inner_html', () => {
    const { container } = render(<AssistantText text="<b>x</b>" />);
    expect(container.querySelector('b')).toBeNull();
    expect(container.innerHTML).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});
