<?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.055): old front-page UnionRadio/video endpoint, replaced by the uHub (UnionRadio = uhub-api/server/unionradio.ts; log out = uHub). Nothing live calls it (front-page.php's only callers are inside the 13.054 commented-out blocks, except the old "Logout" menu link). To be DELETED before the push once Salem confirms nothing depends on it (any star-slash below was written with a backslash between them so the comment stays closed). =====
<?php
include "db.Conn.Ver01.php";

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $videoId = intval($_POST['videoId']);

    // Prepare and bind
    $stmt = $conn->prepare("UPDATE audios SET video_played = video_played + 1 WHERE id = ?");
    $stmt->bind_param("i", $videoId);

    if ($stmt->execute()) {
        echo "Record updated successfully";
    } else {
        echo "Error updating record: " . $stmt->error;
    }

    $stmt->close();
} else {
    echo "Invalid request method.";
}

$conn->close();
?>

===== END of out-of-date file ===== */
http_response_code(410);
