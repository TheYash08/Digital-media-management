import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import SlideTabs from '../ui/tabs';
import { sectionTabs } from './navigation';

export const SectionTabs = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { isOwner, isManager } = useAuth();
  const section = sectionTabs({ pathname, search, isOwner, isManager });
  if (!section) return null;
  return (
    <SlideTabs label={section.label} tabs={section.tabs} value={section.at} className="mb-6"
      onChange={(id) => navigate(section.tabs.find((t) => t.id === id).to)} />
  );
};

export default SectionTabs;
