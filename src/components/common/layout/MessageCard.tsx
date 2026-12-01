import React from 'react';

/**
 * A page's empty, not-found or failed state in the panel shell: centered muted text at 48px vertical padding.
 * The children carry the message and any action ("Try again", a way back); `role` and other attributes pass through.
 */
export const MessageCard: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className = '', children, ...rest }) => (
  <div {...rest} className={`bg-lmu-card border border-lmu-border rounded-2xl py-12 px-6 text-center text-xs text-lmu-muted ${className}`}>
    {children}
  </div>
);
