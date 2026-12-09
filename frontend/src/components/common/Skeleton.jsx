import React from 'react';

export const Skeleton = ({ className = '', variant = 'text' }) => {
  const baseClasses = 'animate-pulse bg-gray-200 rounded';
  
  if (variant === 'circle') {
    return <div className={`${baseClasses} rounded-full ${className}`} />;
  }
  
  if (variant === 'card') {
    return <div className={`${baseClasses} rounded-md h-40 w-full ${className}`} />;
  }

  return <div className={`${baseClasses} h-4 ${className}`} />;
};

export const TaskCardSkeleton = () => (
  <div className="bg-white p-4 rounded-md border border-[#E5E7EB] space-y-3">
    <div className="flex justify-between items-start">
      <Skeleton className="w-1/2 h-4" />
      <Skeleton className="w-16 h-4 rounded" />
    </div>
    <Skeleton className="w-full h-8" />
    <div className="flex justify-between items-center pt-2">
      <div className="flex items-center gap-2">
        <Skeleton variant="circle" className="w-5 h-5" />
        <Skeleton className="w-20 h-3" />
      </div>
      <Skeleton className="w-20 h-5 rounded" />
    </div>
  </div>
);

export const DashboardStatsSkeleton = () => (
  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
    {[...Array(6)].map((_, i) => (
      <div key={i} className="bg-white p-3 rounded-md border border-[#E5E7EB] space-y-2">
        <Skeleton className="w-16 h-3" />
        <Skeleton className="w-10 h-6" />
      </div>
    ))}
  </div>
);
