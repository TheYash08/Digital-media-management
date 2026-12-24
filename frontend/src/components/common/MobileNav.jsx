import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, Ellipsis, HardDrive, Plug, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { navFor, isHere } from './navigation';
import { Dialog } from '../ui/dialog';

const Item = ({ icon: Icon, label, on, ...props }) => {
  const Tag = props.to ? Link : 'button';
  return (
    <Tag {...props} {...(props.to ? {} : { type: 'button' })} aria-current={on ? 'page' : undefined}
      className={`flex-1 min-w-0 h-[60px] flex flex-col items-center justify-center gap-1 text-tiny font-semibold ${on ? 'text-purple' : 'text-mute'}`}>
      <Icon className="w-[21px] h-[21px]" strokeWidth={on ? 2.2 : 1.8} aria-hidden="true" />
      <span className="truncate">{label}</span>
    </Tag>
  );
};

// Phones: four places by the thumb, the rest under More.
export const MobileNav = () => {
  const auth = useAuth();
  const { pathname } = useLocation();
  const [more, setMore] = useState(false);
  const all = navFor(auth);
  const wanted = ['/dashboard', '/tasks', '/reviews', '/files', ...(auth.isOwner || auth.isManager ? [] : ['/attendance'])];
  const main = all.filter((i) => wanted.includes(i.to));
  const rest = [
    ...all.filter((i) => !main.includes(i)),
    { label: 'Notifications', to: '/notifications', icon: Bell, match: ['/notifications'] },
    ...(auth.isOwner ? [{ label: 'Storage', to: '/storage', icon: HardDrive, match: ['/storage'] }, { label: 'Integrations', to: '/settings/integrations', icon: Plug, match: ['/settings'] }] : []),
    { label: 'Profile', to: '/profile', icon: User, match: ['/profile'] }
  ];
  const showMore = auth.isOwner || auth.isManager;
  return (
    <>
      <nav aria-label="Main" className={`lg:hidden fixed bottom-0 inset-x-0 z-40 bg-page border-t border-line flex pb-[env(safe-area-inset-bottom)]`}>
        {main.map((i) => <Item key={i.to} to={i.to} icon={i.icon} label={i.label} on={isHere(i, pathname)} />)}
        {showMore && <Item icon={Ellipsis} label="More" on={rest.some((i) => isHere(i, pathname))} onClick={() => setMore(true)} />}
      </nav>
      {more && (
        <Dialog title="More" onClose={() => setMore(false)}>
          <div className="-mx-2">
            {rest.map((i) => (
              <Link key={i.to} to={i.to} onClick={() => setMore(false)} className="menu-item min-h-12 text-read"><i.icon aria-hidden="true" />{i.label}</Link>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
};

export default MobileNav;
