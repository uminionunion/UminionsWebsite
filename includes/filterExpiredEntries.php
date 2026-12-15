<?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.055): old front-page UnionRadio/video endpoint, replaced by the uHub (UnionRadio = uhub-api/server/unionradio.ts; log out = uHub). Nothing live calls it (front-page.php's only callers are inside the 13.054 commented-out blocks, except the old "Logout" menu link). To be DELETED before the push once Salem confirms nothing depends on it (any star-slash below was written with a backslash between them so the comment stays closed). =====
<?php //this php file failed (cause my stuff is on timers and this didnt work). it was removed but it was part of "MergeThisVersion050.01"
include "db.Conn.Ver01.php";

// Fetch entries that are still within 14 days of their scheduled play date
$sql = "SELECT * FROM audios WHERE audio_scheduled_time_to_play >= NOW() - INTERVAL 14 DAY ORDER BY audio_scheduled_time_to_play ASC";
$result = $conn->query($sql);

$filteredEntries = [];

if ($result->num_rows > 0) {
    while ($row = $result->fetch_assoc()) {
        $filteredEntries[] = $row;
    }
}

// Return filtered entries in JSON format
echo json_encode($filteredEntries);

$conn->close();
?>

===== END of out-of-date file ===== */
http_response_code(410);
