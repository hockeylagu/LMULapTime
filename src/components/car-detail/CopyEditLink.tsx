import React from 'react';
import { Link } from 'react-router';
import { SlidersVertical } from 'lucide-react';
import { FOCUS_RING } from '../common/buttonStyles.js';

/** "Edit" on a setup the app never changes (a driven setup, a game file): the setup builder on a copy, saved as a new setup of the driver's. */
export const CopyEditLink: React.FC<{ href: string; what: string }> = ({ href, what }) => (
  <Link to={href} aria-label={`Edit a copy of ${what}`} title="Edit a copy in the setup builder: Save keeps it as a new setup of yours, this one stays as it is"
    className={`inline-flex items-center gap-1 rounded-sm text-lmu-text-soft hover:text-white hover:underline underline-offset-4 ${FOCUS_RING}`}>
    <SlidersVertical className="size-3" aria-hidden="true" />Edit
  </Link>
);
