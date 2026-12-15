<?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.055): old legacy PHP login logout (redirects to the old /URTesting001 page), replaced by the uHub (UnionRadio = uhub-api/server/unionradio.ts; log out = uHub). Nothing live calls it (front-page.php's only callers are inside the 13.054 commented-out blocks, except the old "Logout" menu link). To be DELETED before the push once Salem confirms nothing depends on it (any star-slash below was written with a backslash between them so the comment stays closed). =====
<?php
require 'db.Conn.Ver01.php';
$_SESSION = [];
session_unset();
session_destroy();
header("Location: /URTesting001/MergeThisVersion010.03.php"); // <<<Okay, this is funky. to "go back" a page, its a backslash. but when i do one, it skips my whole folder. so when logging out, double check this be working then
===== END of out-of-date file ===== */
http_response_code(410);
