import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CarIdentity } from '../../../src/components/vehicle/CarIdentity.js';

vi.mock('../../../src/components/vehicle/useVehicleLogos.js', () => ({
  useVehicleLogos: () => ({
    logos: { Porsche: '<svg></svg>' },
    getLogoSvg: (car?: string | null) => car?.toLowerCase().match(/porsche|bmw/) ? { brand: 'Porsche', svg: '<svg></svg>' } : null,
  }),
}));

describe('CarIdentity', () => {
  it('shows a decorative logo, the name and the class badge on one row', () => {
    const { container } = render(<CarIdentity carType="Porsche 911 GT3 R LMGT3" carClass="GT3" nameClassName="text-white" />);

    const logo = screen.getByTestId('car-logo');
    expect(logo).toHaveAttribute('alt', '');
    expect(logo).not.toHaveAttribute('title');
    expect(screen.getByText('Porsche 911 GT3 R LMGT3')).toHaveClass('text-white', 'truncate');
    expect(screen.getByTestId('car-class-badge')).toHaveTextContent('GT3');
    expect(container.firstChild).toHaveAttribute('title', 'Porsche 911 GT3 R LMGT3');
  });

  it('leaves the badge out without a class', () => {
    render(<CarIdentity carType="Porsche 963" />);
    expect(screen.queryByTestId('car-class-badge')).toBeNull();
  });

  it('renders nothing for an unknown car unless an empty label is given', () => {
    const { container, rerender } = render(<CarIdentity carType={null} />);
    expect(container.firstChild).toBeNull();

    rerender(<CarIdentity carType={null} emptyLabel="N/A" fallbackIcon />);
    expect(screen.getByText('N/A')).toBeInTheDocument();
    expect(container.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  describe('linked', () => {
    it('makes the logo and name one link to the page of a listed car, the badge outside it', () => {
      render(<CarIdentity carType="BMW M4 LMGT3" carClass="GT3" linked />);
      const link = screen.getByRole('link', { name: 'BMW M4 LMGT3' });
      expect(link).toHaveAttribute('href', '/car/gt3-bmw-m4-lmgt3');
      expect(link).toHaveAttribute('title', 'Open the BMW M4 LMGT3 page');
      expect(link).toHaveClass('hover:underline');
      expect(link).toContainElement(screen.getByTestId('car-logo'));
      expect(link).not.toContainElement(screen.getByTestId('car-class-badge'));
    });

    it('stays plain text for a car off the list or without a class', () => {
      const { rerender } = render(<CarIdentity carType="Some Mod GT3" carClass="GT3" linked />);
      expect(screen.queryByRole('link')).toBeNull();
      rerender(<CarIdentity carType="BMW M4 LMGT3" linked />);
      expect(screen.queryByRole('link')).toBeNull();
    });

    it('renders as before when not linked', () => {
      const { container } = render(<CarIdentity carType="BMW M4 LMGT3" carClass="GT3" />);
      expect(screen.queryByRole('link')).toBeNull();
      expect(container.firstChild).toHaveAttribute('title', 'BMW M4 LMGT3');
    });

    it('does not pass its click to an enclosing handler', () => {
      const onRow = vi.fn();
      render(<div onClick={onRow}><CarIdentity carType="BMW M4 LMGT3" carClass="GT3" linked /></div>);
      fireEvent.click(screen.getByRole('link'));
      expect(onRow).not.toHaveBeenCalled();
    });
  });
});
