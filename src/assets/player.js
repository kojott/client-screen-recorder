const v = $('v');
v.onerror = () => { $('error').hidden = false; };
v.onloadedmetadata = () => findLength(v);
