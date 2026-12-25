'use client';

import Topbar from './Topbar';

export default function AdminHeader(/** @type {any} */ props) {
  return (
    <div className="head-wrap">
      <Topbar {...props} />
    </div>
  );
}
