import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { SetupNames } from '../../../src/components/setups/SetupNames.js';

describe('SetupNames', () => {
  it('renders nothing without a name', () => {
    const { container } = render(<SetupNames saved={[]} files={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows a file name with the file icon, soft and not mono, saying what it is to screen readers', () => {
    render(<SetupNames saved={[]} files={['GT3_M4_Balanced_Bahrain']} />);
    const element = screen.getByTestId('setup-names');
    expect(element).toHaveTextContent('Setup file: GT3_M4_Balanced_Bahrain');
    expect(element).toHaveAttribute('title', 'Reads the same as this setup:\nSetup file: GT3_M4_Balanced_Bahrain');
    expect(element).toHaveClass('text-lmu-text-soft');
    expect(element).not.toHaveClass('font-mono');
    const files = screen.getByTestId('setup-file-names');
    expect(files.querySelector('svg')).toHaveClass('lucide-file-text');
    expect(files).toHaveAttribute('aria-hidden', 'true');
    expect(within(files).getByText('GT3_M4_Balanced_Bahrain')).toHaveClass('truncate');
    expect(screen.queryByTestId('setup-saved-names')).toBeNull();
    expect(screen.queryByText(/^\+/)).toBeNull();
  });

  it('puts the saved names first with the keeping icon, then the files, each with how many more, every name on hover', () => {
    render(<SetupNames saved={['Bahrain race', 'Bahrain quali']} files={['A_file', 'B_file', 'C_file']} />);
    const element = screen.getByTestId('setup-names');
    expect(element).toHaveAttribute('title', 'Reads the same as this setup:\nSaved setups: Bahrain race, Bahrain quali\nSetup files: A_file, B_file, C_file');
    expect(element).toHaveTextContent(/^Saved setups: Bahrain race, Bahrain quali\. Setup files: A_file, B_file, C_file/);
    const [saved, files] = [screen.getByTestId('setup-saved-names'), screen.getByTestId('setup-file-names')];
    expect(saved.compareDocumentPosition(files) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(saved.querySelector('svg')).toHaveClass('lucide-bookmark');
    expect(saved).toHaveTextContent('Bahrain race+1');
    expect(files).toHaveTextContent('A_file+2');
  });
});
