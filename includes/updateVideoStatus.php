<?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.055): old front-page UnionRadio/video endpoint, replaced by the uHub (UnionRadio = uhub-api/server/unionradio.ts; log out = uHub). Nothing live calls it (front-page.php's only callers are inside the 13.054 commented-out blocks, except the old "Logout" menu link). To be DELETED before the push once Salem confirms nothing depends on it (any star-slash below was written with a backslash between them so the comment stays closed). =====
<?php
include "db.Conn.Ver01.php";

// Get the JSON input
$data = json_decode(file_get_contents('php://input'), true);
$videoId = $data['id'];

// Update the video_played field in the database
$sql = "UPDATE audios SET video_played = 1 WHERE id = ?";
$stmt = $conn->prepare($sql);
$stmt->bind_param('i', $videoId);

$response = [];
if ($stmt->execute()) {
    $response['status'] = 'success';
} else {
    $response['status'] = 'error';
    $response['message'] = $stmt->error;
}

echo json_encode($response);

$stmt->close();
$conn->close();
?>

===== END of out-of-date file ===== */
http_response_code(410);
