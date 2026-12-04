import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { PageTitle } from './PageTitle';

describe('PageTitle', () => {
  it('should_set_the_document_title_with_the_brand_suffix', async () => {
    const { container } = render(<PageTitle page="Orders" />);
    expect(document.title).toBe('Orders | Parcel');
    await expectNoA11yViolations(container);
  });

  it('should_use_the_last_rendered_title', () => {
    render(
      <>
        <PageTitle page="Orders" />
        <PageTitle page="Order 2EF4C203" />
      </>,
    );
    expect(document.title).toBe('Order 2EF4C203 | Parcel');
  });

  it('should_change_the_title_when_the_page_changes', () => {
    const { rerender } = render(<PageTitle page="Order" />);
    expect(document.title).toBe('Order | Parcel');
    rerender(<PageTitle page="Order 2EF4C203" />);
    expect(document.title).toBe('Order 2EF4C203 | Parcel');
  });
});
