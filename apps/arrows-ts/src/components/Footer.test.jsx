import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Footer from './Footer';

afterEach(cleanup);

it('shows Help and About, which call their callbacks', () => {
  const onHelpClick = vi.fn();
  const onAboutClick = vi.fn();
  render(<Footer onHelpClick={onHelpClick} onAboutClick={onAboutClick} />);
  expect(screen.getByText('Sirdar Studio')).toBeTruthy();
  fireEvent.click(screen.getByText('Help'));
  expect(onHelpClick).toHaveBeenCalledTimes(1);
  expect(onAboutClick).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('About'));
  expect(onAboutClick).toHaveBeenCalledTimes(1);
});

it('has no links', () => {
  const { container } = render(
    <Footer onHelpClick={() => {}} onAboutClick={() => {}} />
  );
  expect(container.querySelectorAll('[href]')).toHaveLength(0);
});
