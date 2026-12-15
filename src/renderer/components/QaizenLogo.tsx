/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useId } from 'react';

interface QaizenLogoProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const QaizenLogo: React.FC<QaizenLogoProps> = ({
  size = 34,
  className,
  style,
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `qaizen-bg-${uid}`;
  const amberId = `qaizen-amber-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      role="img"
      aria-label="QAizen Logo"
      className={className}
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle', ...style }}
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1E2547" />
          <stop offset="1" stopColor="#0E1127" />
        </linearGradient>
        <linearGradient id={amberId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFC25A" />
          <stop offset="1" stopColor="#F08A24" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill={`url(#${bgId})`} />
      <g transform="rotate(59.6 256 256)" fill="none" strokeLinecap="round">
        <circle
          cx="256"
          cy="256"
          r="136"
          stroke="#F4E9D3"
          strokeWidth="34"
          strokeDasharray="140 689.4"
        />
        <circle
          cx="256"
          cy="256"
          r="136"
          stroke="#F4E9D3"
          strokeWidth="34"
          strokeDasharray="140 689.4"
          strokeDashoffset="-207.4"
          opacity=".92"
        />
        <circle
          cx="256"
          cy="256"
          r="136"
          stroke="#F4E9D3"
          strokeWidth="34"
          strokeDasharray="140 689.4"
          strokeDashoffset="-414.7"
          opacity=".92"
        />
        <circle
          cx="256"
          cy="256"
          r="136"
          stroke={`url(#${amberId})`}
          strokeWidth="34"
          strokeDasharray="140 689.4"
          strokeDashoffset="-622.1"
        />
      </g>
      <polyline
        points="196,262 238,304 318,212"
        fill="none"
        stroke="#F4E9D3"
        strokeWidth="36"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
