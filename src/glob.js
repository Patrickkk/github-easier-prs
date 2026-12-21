// Same rules as .gitignore: a pattern without "/" matches the file name in any folder,
// a pattern with "/" matches the path from the repository root.
function pathMatchesPattern(path, pattern) {
  let glob = pattern.trim();
  if (!glob || glob.startsWith('#')) return false;
  if (glob.endsWith('/')) glob += '**';

  const matchesWholePath = glob.includes('/');
  const subject = matchesWholePath ? path : path.slice(path.lastIndexOf('/') + 1);
  return globToRegExp(glob.replace(/^\//, '')).test(subject);
}

function findMatchingPattern(path, patterns) {
  return patterns.find(pattern => pathMatchesPattern(path, pattern));
}

function globToRegExp(glob) {
  let source = '';
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i];
    if (char === '*' && glob[i + 1] === '*') {
      const followedBySlash = glob[i + 2] === '/';
      source += followedBySlash ? '(?:.*/)?' : '.*';
      i += followedBySlash ? 2 : 1;
    } else if (char === '*') {
      source += '[^/]*';
    } else if (char === '?') {
      source += '[^/]';
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${source}$`, 'i');
}
