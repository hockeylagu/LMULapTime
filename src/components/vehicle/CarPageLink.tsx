import React from 'react';
import { Link } from 'react-router';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { linkClickHandler } from '../../utils/linkClick.js';
import { listedCarHref } from './carHref.js';

export interface CarPageLinkProps {
  carType?: string | null;
  carClass?: string | null;
  className?: string;
  children: React.ReactNode;
}

/**
 * Makes a car's name (and logo) a link to its page when the car is one of the game's list; any other car shows as it is.
 * The click stays here, so a row or card around it keeps its own.
 */
export const CarPageLink: React.FC<CarPageLinkProps> = ({ carType, carClass, className = '', children }) => {
  const href = listedCarHref(carClass, carType);
  if (!href) return <>{children}</>;
  return (
    <Link to={href} title={`Open the ${carType} page`} onClick={linkClickHandler(undefined, { stop: true })}
      className={`relative z-10 flex items-center gap-1.5 min-w-0 rounded-sm hover:underline underline-offset-4 ${FOCUS_RING} ${className}`}>
      {children}
    </Link>
  );
};
