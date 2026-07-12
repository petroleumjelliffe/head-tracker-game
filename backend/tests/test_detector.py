import math
import numpy as np
import pytest
from detector import CameraConfig, apply_calibration_offsets, estimate_fx_from_detection
from bundle import tag_obj_pts, bundle_obj_pts, TAG_SIZE_M, TAG_SPACING_M, BUNDLE_TAG_IDS

def test_apply_calibration_offsets_centers_on_screen():
    """Tag directly below camera center, no rotation → x offset should be near 0."""
    result = apply_calibration_offsets(
        tx=0.0, ty=20.0, tz=60.0,
        rx=0.0, ry=0.0, rz=0.0,
        camera_to_screen_x_cm=0.0,
        camera_to_screen_y_cm=15.0,
        tag_to_eye_y_cm=10.0,
        tag_to_eye_z_cm=2.0,
    )
    assert result["eye_x"] == pytest.approx(0.0)
    # ty=20, tag_eye_y=10 → eye_y_cam=30; screen_center_y=15 → rel_y=15 below center → scene_y=-15
    assert result["eye_y"] == pytest.approx(-15.0)
    assert result["eye_z"] == pytest.approx(62.0)  # 60 + 2

def test_apply_calibration_offsets_left_offset():
    """Tag 10cm left in the camera's own frame (tx=-10), no rotation, means
    the user has physically moved 10cm to their own right — the camera
    faces the user, so left/right mirrors like facing another person.
    eye_x should be +10."""
    result = apply_calibration_offsets(
        tx=-10.0, ty=20.0, tz=60.0,
        rx=0.0, ry=0.0, rz=0.0,
        camera_to_screen_x_cm=0.0,
        camera_to_screen_y_cm=15.0,
        tag_to_eye_y_cm=10.0,
        tag_to_eye_z_cm=0.0,
    )
    assert result["eye_x"] == pytest.approx(10.0)

def test_apply_calibration_offsets_rotates_eye_offset_with_tag():
    """The tag-to-eye lever arm must rotate with the tag's own orientation,
    since the eye and tag are rigidly attached to the head. A 90-degree yaw
    (ry=pi/2) should swap the offset's z-component into x: the tag-frame
    offset [0, tag_to_eye_y_cm, tag_to_eye_z_cm] becomes camera-frame
    [tag_to_eye_z_cm, tag_to_eye_y_cm, 0] under R_y(90deg)."""
    result = apply_calibration_offsets(
        tx=0.0, ty=0.0, tz=0.0,
        rx=0.0, ry=math.pi / 2, rz=0.0,
        camera_to_screen_x_cm=0.0,
        camera_to_screen_y_cm=0.0,
        tag_to_eye_y_cm=10.0,
        tag_to_eye_z_cm=2.0,
    )
    assert result["eye_x"] == pytest.approx(-2.0)
    assert result["eye_y"] == pytest.approx(-10.0)
    assert result["eye_z"] == pytest.approx(0.0, abs=1e-9)

def test_estimate_fx_from_detection():
    """fx = pixel_width * distance_cm / tag_size_cm."""
    fx = estimate_fx_from_detection(
        pixel_width=120.0,
        distance_cm=50.0,
        tag_size_cm=8.9,
    )
    assert fx == pytest.approx(120.0 * 50.0 / 8.9, rel=1e-4)

def test_camera_config_defaults():
    config = CameraConfig(image_width=640, image_height=480, tag_size_m=0.089)
    assert config.cx == pytest.approx(320.0)
    assert config.cy == pytest.approx(240.0)
    assert config.tag_size_m == 0.089


# ---------------------------------------------------------------------------
# Bundle geometry tests
# ---------------------------------------------------------------------------

def test_bundle_tag_corners_are_centred_on_tag_centre():
    """The centroid of each tag's four corners should equal the tag's centre in
    the bundle frame."""
    OFF = TAG_SPACING_M / 2
    expected_centres = {
        0: (-OFF, -OFF), 1: (OFF, -OFF),
        2: (-OFF,  OFF), 3: (OFF,  OFF),
    }
    for tid in BUNDLE_TAG_IDS:
        pts = tag_obj_pts(tid)          # (4, 3)
        centroid = pts.mean(axis=0)
        cx, cy = expected_centres[tid]
        assert centroid[0] == pytest.approx(cx, abs=1e-9)
        assert centroid[1] == pytest.approx(cy, abs=1e-9)
        assert centroid[2] == pytest.approx(0.0, abs=1e-9)


def test_bundle_tag_corners_span_correct_size():
    """Each tag's corners should span exactly TAG_SIZE_M in both x and y."""
    for tid in BUNDLE_TAG_IDS:
        pts = tag_obj_pts(tid)
        x_span = pts[:, 0].max() - pts[:, 0].min()
        y_span = pts[:, 1].max() - pts[:, 1].min()
        assert x_span == pytest.approx(TAG_SIZE_M, abs=1e-9)
        assert y_span == pytest.approx(TAG_SIZE_M, abs=1e-9)


def test_bundle_all_four_tags_are_symmetric():
    """The bundle as a whole should be centred at the origin: the mean of all
    16 corners should be (0, 0, 0)."""
    all_pts = bundle_obj_pts(list(BUNDLE_TAG_IDS))
    centroid = all_pts.mean(axis=0)
    np.testing.assert_allclose(centroid, [0, 0, 0], atol=1e-9)


def test_bundle_obj_pts_stacks_in_id_order():
    """bundle_obj_pts([0,1]) should be the vertical stack of tag_obj_pts(0)
    followed by tag_obj_pts(1)."""
    combined = bundle_obj_pts([0, 1])
    expected = np.vstack([tag_obj_pts(0), tag_obj_pts(1)])
    np.testing.assert_array_equal(combined, expected)
