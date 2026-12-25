'use client';

import Topbar, { type TopbarProps } from './Topbar';

export default function AdminHeader(props: TopbarProps) {
  return (
    <div className="head-wrap">
      <Topbar {...props} />
    </div>
  );
}
