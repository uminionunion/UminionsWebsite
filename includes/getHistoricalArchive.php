<?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.055): old front-page UnionRadio/video endpoint, replaced by the uHub (UnionRadio = uhub-api/server/unionradio.ts; log out = uHub). Nothing live calls it (front-page.php's only callers are inside the 13.054 commented-out blocks, except the old "Logout" menu link). To be DELETED before the push once Salem confirms nothing depends on it (any star-slash below was written with a backslash between them so the comment stays closed). =====
<?php
// Include your database connection
include "db.Conn.Ver01.php";

// Fetch all audio entries from the database, ordered by highest ID first
$sql = "SELECT id, audio_title_user_uploaded, audio_description, audio_logo_url, audio_url, audio_scheduled_time_to_play, audio_time_actually_played, audio_time_actually_ended, Upvote_Column, Downvote_Column FROM audios ORDER BY id DESC";
$result = $conn->query($sql);

$audioEntries = [];

if ($result->num_rows > 0) {
    while($row = $result->fetch_assoc()) {
        $audioEntries[] = [
            'id' => $row['id'],
            'title' => $row['audio_title_user_uploaded'],
            'description' => $row['audio_description'],
            'logoUrl' => $row['audio_logo_url'],
            'audioUrl' => $row['audio_url'],
            'scheduledTime' => $row['audio_scheduled_time_to_play'],
            'actualPlayedTime' => $row['audio_time_actually_played'],
            'actualEndTime' => $row['audio_time_actually_ended'],
            'upvotes' => $row['Upvote_Column'],
            'downvotes' => $row['Downvote_Column']
        ];
    }
    echo json_encode(['status' => 'success', 'audios' => $audioEntries]);
} else {
    echo json_encode(['status' => 'error', 'message' => 'No audio entries found']);
}

$conn->close();
?>

===== END of out-of-date file ===== */
http_response_code(410);
