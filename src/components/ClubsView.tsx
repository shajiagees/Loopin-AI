import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import { BadgeCheck, Search, UserCheck, UserPlus, Users } from 'lucide-react';
import { db } from '../firebase';
import { COLLEGE_NAME } from '../seedData';
import { updatePrivateProfile } from '../services/campusDb';
import type { Club, ClubCategory, UserPrivateProfile } from '../types';

const CLUB_CATEGORIES: Array<'All' | ClubCategory> = [
  'All',
  'Coding',
  'Robotics',
  'Photography',
  'Music',
  'Dance',
  'Sports',
  'Environment',
  'Entrepreneurship',
];

interface ClubsViewProps {
  user: User;
  privateProfile: UserPrivateProfile;
  clubs: Club[];
}

export const ClubsView: React.FC<ClubsViewProps> = ({
  user,
  privateProfile,
  clubs,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | ClubCategory>('All');

  const filteredClubs = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return clubs.filter((c) => {
      if (selectedCategory !== 'All' && c.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.coordinatorName.toLowerCase().includes(q)
      );
    });
  }, [clubs, searchQuery, selectedCategory]);

  async function toggleFollow(club: Club) {
    const isFollowing = privateProfile.followedClubIds.includes(club.id);
    const nextFollowed = isFollowing
      ? privateProfile.followedClubIds.filter((id) => id !== club.id)
      : [...privateProfile.followedClubIds, club.id];
    await updatePrivateProfile(user.uid, { followedClubIds: nextFollowed });
    await updateDoc(doc(db, 'clubs', club.id), {
      memberCount: Math.max(0, club.memberCount + (isFollowing ? -1 : 1)),
      updatedAt: new Date().toISOString(),
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            DCCE Clubs & Student Collectives
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Follow coding, robotics, music, photography, and technical clubs at {COLLEGE_NAME}.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search DCCE clubs, coordinators, or topics..."
            aria-label="Search clubs"
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {CLUB_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Club Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {filteredClubs.map((club) => {
          const isFollowing = privateProfile.followedClubIds.includes(club.id);
          return (
            <div
              key={club.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <span>{club.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{club.collegeName}</span>
                    </p>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-1 flex items-center gap-1.5">
                      <span>{club.name}</span>
                      {club.verified && (
                        <BadgeCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleFollow(club)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      isFollowing
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {isFollowing ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        Following
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        Follow
                      </>
                    )}
                  </button>
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {club.description}
                </p>

                {club.latestAnnouncement && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Latest Announcement
                    </p>
                    <p className="text-xs text-slate-700 dark:text-slate-200 mt-0.5 leading-relaxed">
                      {club.latestAnnouncement}
                    </p>
                  </div>
                )}

                {club.activities && club.activities.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Regular Activities
                    </p>
                    <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1 list-disc list-inside">
                      {club.activities.map((act) => (
                        <li key={act}>{act}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Coordinator: {club.coordinatorName}</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Users className="w-3.5 h-3.5" />
                  {club.memberCount} members
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
