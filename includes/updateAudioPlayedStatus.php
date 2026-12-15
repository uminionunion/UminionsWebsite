<?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.055): old front-page UnionRadio/video endpoint, replaced by the uHub (UnionRadio = uhub-api/server/unionradio.ts; log out = uHub). Nothing live calls it (front-page.php's only callers are inside the 13.054 commented-out blocks, except the old "Logout" menu link). To be DELETED before the push once Salem confirms nothing depends on it (any star-slash below was written with a backslash between them so the comment stays closed). =====
<?php
header('Content-Type: application/json');

// Include your database connection
include "db.Conn.Ver01.php";

if ($_SERVER['REQUEST_METHOD'] == 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    $audio_id = $data['audio_id'];
    $played_already = $data['played_already'];

    $stmt = $conn->prepare("UPDATE audios SET Played_Already = ? WHERE id = ?");
    $stmt->bind_param("ii", $played_already, $audio_id);
    if ($stmt->execute()) {
        echo json_encode(['status' => 'success']);
    } else {
        echo json_encode(['status' => 'error', 'message' => 'Update failed']);
    }
    $stmt->close();
    $conn->close();
}
?>

===== END of out-of-date file ===== */
http_response_code(410);
