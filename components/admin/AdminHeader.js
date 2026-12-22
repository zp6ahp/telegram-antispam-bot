'use client';

import Topbar from './Topbar';

export default function AdminHeader(props) {
  return (
    <div className="head-wrap">
      <Topbar {...props} />
    </div>
  );
}
